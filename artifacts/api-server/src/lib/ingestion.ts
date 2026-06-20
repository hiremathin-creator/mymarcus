import { db, documentsTable, documentChunksTable } from "@workspace/db";
import { eq } from "drizzle-orm";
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

export async function scrapeYoutube(
  url: string
): Promise<{ content: string; title: string; channelName: string | undefined }> {
  const { YoutubeTranscript } = await import("youtube-transcript");
  const urlObj = new URL(url);
  const videoId = urlObj.searchParams.get("v") ?? urlObj.pathname.split("/").pop();
  if (!videoId) throw new Error("Could not extract YouTube video ID from URL");

  // --- Primary path: full transcript ---
  let transcriptError: unknown;
  try {
    const transcriptItems = await YoutubeTranscript.fetchTranscript(videoId);
    if (!transcriptItems || transcriptItems.length === 0) {
      throw new Error("No transcript available for this YouTube video");
    }

    const content = transcriptItems.map((item) => item.text).join(" ");

    // Fetch metadata (best-effort)
    const { title, channelName } = await fetchYoutubePageMetadata(url, videoId);
    return { content, title, channelName };
  } catch (err) {
    transcriptError = err;
  }

  // --- Fallback: page metadata (title + description) ---
  const { title, channelName, description } = await fetchYoutubePageMetadata(url, videoId);

  if (!description) {
    // Nothing useful — surface the original transcript error
    throw transcriptError;
  }

  const content = [
    `Title: ${title}`,
    channelName ? `Channel: ${channelName}` : "",
    "",
    `Description:\n${description}`,
    "",
    "[Note: This video does not have a transcript available. The above description was indexed instead.]",
  ]
    .filter((line) => line !== undefined)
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

  const tweets = tweetsData.data.map((t) => t.text);
  const label = description ? `${name} (@${handle}) — ${description}` : `${name} (@${handle})`;
  return `${label} tweets\n\n${tweets.join("\n")}`;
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
