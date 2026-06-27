import { db, documentsTable, documentChunksTable, mentorsTable, usageTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { chunkText } from "./chunker";
import { logger } from "./logger";

const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_BATCH_SIZE = 100;

async function getEmbeddingClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
  const { default: OpenAI } = await import("openai");
  return new OpenAI({ apiKey });
}

async function generateEmbeddings(texts: string[]): Promise<(number[] | null)[]> {
  try {
    const client = await getEmbeddingClient();
    const results: (number[] | null)[] = [];
    for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
      const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
      const response = await client.embeddings.create({
        model: EMBEDDING_MODEL,
        input: batch,
      });
      for (const item of response.data) {
        results.push(item.embedding);
      }
    }
    return results;
  } catch (err) {
    logger.warn({ err }, "Embedding generation failed — chunks will be stored without embeddings");
    return texts.map(() => null);
  }
}

export async function processAndChunkDocument(
  documentId: number,
  mentorId: number,
  content: string
): Promise<void> {
  try {
    const chunks = chunkText(content);

    if (chunks.length === 0) {
      await db
        .update(documentsTable)
        .set({ status: "failed", errorMessage: "No content could be extracted" })
        .where(eq(documentsTable.id, documentId));
      return;
    }

    const embeddings = await generateEmbeddings(chunks);

    const chunkRows = chunks.map((chunk, idx) => ({
      documentId,
      mentorId,
      content: chunk,
      chunkIndex: idx,
      embedding: embeddings[idx] ?? null,
    }));

    await db.insert(documentChunksTable).values(chunkRows);
    await db
      .update(documentsTable)
      .set({ status: "ready", chunkCount: chunks.length })
      .where(eq(documentsTable.id, documentId));

    db.select({ userId: mentorsTable.userId })
      .from(mentorsTable)
      .where(eq(mentorsTable.id, mentorId))
      .then(([mentor]) => {
        if (!mentor?.userId) return;
        const month = new Date().toISOString().slice(0, 7);
        return db
          .insert(usageTable)
          .values({ userId: mentor.userId, month, documentCount: 1 })
          .onConflictDoUpdate({
            target: [usageTable.userId, usageTable.month],
            set: { documentCount: sql`${usageTable.documentCount} + 1` },
          });
      })
      .catch((err: unknown) => logger.warn({ err, documentId }, "Failed to record document usage"));
  } catch (err) {
    logger.error({ err, documentId }, "Failed to process document");
    await db
      .update(documentsTable)
      .set({ status: "failed", errorMessage: String(err) })
      .where(eq(documentsTable.id, documentId));
  }
}

export async function scrapeUrl(url: string): Promise<string> {
  const { extract } = await import("@extractus/article-extractor");
  const article = await extract(url);
  if (!article?.content) {
    throw new Error("Could not extract article content from URL");
  }
  // Strip HTML tags
  const text = article.content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (!text) throw new Error("Article extracted but contained no readable text");
  return text;
}

async function fetchYoutubePageMetadata(
  url: string,
  videoId: string
): Promise<{ title: string; channelName: string | undefined; description: string }> {
  let title = `YouTube: ${videoId}`;
  let channelName: string | undefined;
  let description = "";

  // oEmbed gives title + author (no API key required)
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`
    );
    if (res.ok) {
      const data = (await res.json()) as { title?: string; author_name?: string };
      if (data.title) title = data.title;
      if (data.author_name) channelName = data.author_name;
    }
  } catch {
    // best-effort
  }

  // Scrape og:description from the YouTube page HTML
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (res.ok) {
      const html = await res.text();
      // Match og:description or description meta tag in either attribute order
      const m =
        html.match(/<meta\s+(?:name|property)="(?:og:description|description)"\s+content="([^"]*)"/) ??
        html.match(/<meta\s+content="([^"]*)"\s+(?:name|property)="(?:og:description|description)"/);
      if (m?.[1]) {
        description = m[1]
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .trim();
      }
    }
  } catch {
    // best-effort
  }

  return { title, channelName, description };
}

/**
 * Primary transcript method: Exa content API.
 * Exa uses its own crawler infrastructure and is NOT blocked by YouTube's
 * cloud-IP restrictions. Returns full page text including the Transcript section.
 */
async function fetchTranscriptViaExa(url: string): Promise<{ content: string; title?: string; channelName?: string }> {
  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) throw new Error("EXA_API_KEY is not set");

  const res = await fetch("https://api.exa.ai/contents", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey },
    body: JSON.stringify({ ids: [url], text: true, livecrawl: "always" }),
  });

  if (!res.ok) throw new Error(`Exa contents API returned ${res.status}`);

  const data = (await res.json()) as {
    results?: Array<{ text?: string; title?: string; author?: string }>;
  };

  const result = data.results?.[0];
  const text = result?.text?.trim();
  if (!text) throw new Error("Exa returned no text content for this YouTube URL");

  return {
    content: text,
    title: result?.title ?? undefined,
    channelName: result?.author ?? undefined,
  };
}

/**
 * Innertube API fallback — uses YouTube's internal mobile API endpoint.
 * Less aggressively blocked than web-page scraping, but still subject to
 * YouTube's cloud-IP restrictions.
 */
async function fetchTranscriptViaInnertube(videoId: string): Promise<string> {
  // Use the TVHTML5 client — it bypasses most consent/bot-check gates
  const playerRes = await fetch("https://www.youtube.com/youtubei/v1/player", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent":
        "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version",
      "X-YouTube-Client-Name": "7",
      "X-YouTube-Client-Version": "7.20240101.00.00",
      "Origin": "https://www.youtube.com",
      "Referer": `https://www.youtube.com/watch?v=${videoId}`,
    },
    body: JSON.stringify({
      videoId,
      context: {
        client: {
          clientName: "TVHTML5",
          clientVersion: "7.20240101.00.00",
          hl: "en",
          gl: "US",
        },
      },
    }),
  });

  if (!playerRes.ok) {
    throw new Error(`Innertube player API returned ${playerRes.status}`);
  }

  const playerData = (await playerRes.json()) as {
    captions?: {
      playerCaptionsTracklistRenderer?: {
        captionTracks?: Array<{ baseUrl: string; languageCode: string; kind?: string }>;
      };
    };
  };

  const tracks =
    playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];

  if (tracks.length === 0) {
    throw new Error("No caption tracks found in Innertube player response");
  }

  // Prefer English; accept any auto-generated (asr) track; fall back to first track
  const track =
    tracks.find((t) => t.languageCode === "en") ??
    tracks.find((t) => t.languageCode?.startsWith("en")) ??
    tracks.find((t) => t.kind === "asr") ??
    tracks[0];

  // json3 format gives us structured caption events
  const captionRes = await fetch(`${track.baseUrl}&fmt=json3`);
  if (!captionRes.ok) {
    throw new Error(`Caption fetch returned ${captionRes.status}`);
  }

  const captionData = (await captionRes.json()) as {
    events?: Array<{ segs?: Array<{ utf8: string }> }>;
  };

  const text = (captionData.events ?? [])
    .filter((e) => e.segs)
    .flatMap((e) => e.segs!.map((s) => s.utf8))
    .filter((s) => s && s !== "\n")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) throw new Error("Innertube caption data was empty after parsing");
  return text;
}

export async function scrapeYoutube(
  url: string
): Promise<{ content: string; title: string; channelName: string | undefined }> {
  const urlObj = new URL(url);
  const videoId = urlObj.searchParams.get("v") ?? urlObj.pathname.split("/").pop();
  if (!videoId) throw new Error("Could not extract YouTube video ID from URL");

  // --- Path 1: Exa content API (not blocked by YouTube's cloud-IP restrictions) ---
  let lastError: unknown;
  try {
    const { content, title: exaTitle, channelName: exaChannel } = await fetchTranscriptViaExa(url);
    // Prefer Exa's extracted title/channel; fall back to oEmbed for any gaps
    const { title: metaTitle, channelName: metaChannel } = await fetchYoutubePageMetadata(url, videoId);
    return {
      content,
      title: exaTitle ?? metaTitle,
      channelName: exaChannel ?? metaChannel,
    };
  } catch (err) {
    lastError = err;
    logger.warn({ err, videoId }, "Exa transcript fetch failed — trying Innertube fallback");
  }

  // --- Path 2: Innertube API ---
  try {
    const content = await fetchTranscriptViaInnertube(videoId);
    const { title, channelName } = await fetchYoutubePageMetadata(url, videoId);
    return { content, title, channelName };
  } catch (err) {
    lastError = err;
    logger.warn({ err, videoId }, "Innertube transcript fetch failed — trying youtube-transcript fallback");
  }

  // --- Path 3: youtube-transcript package (web-page scrape) ---
  try {
    const { YoutubeTranscript } = await import("youtube-transcript");
    const transcriptItems = await YoutubeTranscript.fetchTranscript(videoId);
    if (!transcriptItems || transcriptItems.length === 0) {
      throw new Error("No transcript items returned");
    }
    const content = transcriptItems.map((item) => item.text).join(" ");
    const { title, channelName } = await fetchYoutubePageMetadata(url, videoId);
    return { content, title, channelName };
  } catch (err) {
    lastError = err;
    logger.warn({ err, videoId }, "youtube-transcript fallback failed — trying page metadata");
  }

  // --- Path 3: page metadata (title + description) ---
  const { title, channelName, description } = await fetchYoutubePageMetadata(url, videoId);

  if (!description) {
    throw lastError;
  }

  const content = [
    `Title: ${title}`,
    channelName ? `Channel: ${channelName}` : "",
    "",
    `Description:\n${description}`,
    "",
    "[Note: This video's transcript could not be retrieved. The above title and description were indexed instead.]",
  ]
    .filter(Boolean)
    .join("\n");

  return { content, title, channelName };
}

export async function scrapeTwitterByHandle(handle: string, maxTweets = 100): Promise<string> {
  const bearerToken = process.env.TWITTER_BEARER_TOKEN;
  if (!bearerToken) throw new Error("TWITTER_BEARER_TOKEN is not set");

  // Look up user ID
  const userRes = await fetch(
    `https://api.twitter.com/2/users/by/username/${handle}?user.fields=name,description`,
    { headers: { Authorization: `Bearer ${bearerToken}` } }
  );
  if (!userRes.ok) {
    const text = await userRes.text();
    throw new Error(`Twitter user lookup failed (${userRes.status}): ${text}`);
  }
  const userData = (await userRes.json()) as {
    data?: { id: string; name: string; description?: string };
    errors?: { detail: string }[];
  };
  if (!userData.data) {
    const detail = userData.errors?.[0]?.detail ?? "Unknown error";
    throw new Error(`Twitter user not found: ${detail}`);
  }
  const { id: userId, name, description } = userData.data;

  // Clamp to Twitter API max of 100 per request
  const perPage = Math.min(maxTweets, 100);
  const tweetsRes = await fetch(
    `https://api.twitter.com/2/users/${userId}/tweets?max_results=${perPage}&tweet.fields=created_at,text&exclude=retweets,replies`,
    { headers: { Authorization: `Bearer ${bearerToken}` } }
  );
  if (!tweetsRes.ok) {
    const text = await tweetsRes.text();
    throw new Error(`Twitter timeline fetch failed (${tweetsRes.status}): ${text}`);
  }
  const tweetsData = (await tweetsRes.json()) as {
    data?: { text: string; created_at?: string }[];
    errors?: { detail: string }[];
  };
  if (!tweetsData.data || tweetsData.data.length === 0) {
    throw new Error("No tweets found for this account");
  }

  const tweets = tweetsData.data.map((t) => {
    const date = t.created_at ? t.created_at.slice(0, 10) : "";
    return date ? `[${date}] ${t.text}` : t.text;
  });
  const label = description ? `${name} (@${handle}) — ${description}` : `${name} (@${handle})`;
  return `${label} tweets\n\n${tweets.join("\n\n")}`;
}

export async function scrapeTwitterUrls(urls: string[]): Promise<string> {
  const bearerToken = process.env.TWITTER_BEARER_TOKEN;
  if (!bearerToken) throw new Error("TWITTER_BEARER_TOKEN is not set");

  const tweetIds = urls.map((url) => {
    const match = url.match(/\/status\/(\d+)/);
    return match?.[1];
  }).filter(Boolean) as string[];

  if (tweetIds.length === 0) throw new Error("No valid tweet URLs provided");

  const res = await fetch(
    `https://api.twitter.com/2/tweets?ids=${tweetIds.join(",")}&tweet.fields=created_at,text,author_id&expansions=author_id&user.fields=name,username`,
    { headers: { Authorization: `Bearer ${bearerToken}` } }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Twitter tweet lookup failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as {
    data?: { text: string; author_id: string }[];
    includes?: { users?: { id: string; name: string; username: string }[] };
    errors?: { detail: string }[];
  };
  if (!data.data || data.data.length === 0) {
    throw new Error("No tweets found for the provided URLs");
  }

  const userMap = new Map<string, string>();
  for (const user of data.includes?.users ?? []) {
    userMap.set(user.id, `${user.name} (@${user.username})`);
  }

  const tweets = data.data.map((t) => {
    const author = userMap.get(t.author_id) ?? "Unknown";
    return `${author}: ${t.text}`;
  });

  return `Tweets\n\n${tweets.join("\n")}`;
}
