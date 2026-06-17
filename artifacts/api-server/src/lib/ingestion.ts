import { db, documentsTable, documentChunksTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { chunkText } from "./chunker";
import { logger } from "./logger";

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

    const chunkRows = chunks.map((chunk, idx) => ({
      documentId,
      mentorId,
      content: chunk,
      chunkIndex: idx,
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
  const title = article.title ?? url;
  return `${title}\n\n${text}`;
}

export async function scrapeTwitterByHandle(handle: string, maxTweets = 200): Promise<string> {
  const bearerToken = process.env.TWITTER_BEARER_TOKEN;
  if (!bearerToken) {
    throw new Error(
      "TWITTER_BEARER_TOKEN is not set. Add it to your secrets to use handle-based fetching."
    );
  }

  const username = handle.replace(/^@/, "").trim();
  if (!username) throw new Error("Invalid Twitter handle");

  // Resolve username → user ID
  const userRes = await fetch(
    `https://api.twitter.com/2/users/by/username/${encodeURIComponent(username)}`,
    { headers: { Authorization: `Bearer ${bearerToken}` } }
  );

  if (userRes.status === 402) {
    throw new Error(
      "Twitter API credits depleted. The free developer tier does not include timeline reads — upgrade to the Basic plan ($100/mo) at developer.twitter.com/en/portal/products. In the meantime, use the \"By URL\" tab to import individual tweets for free."
    );
  }
  if (userRes.status === 403) {
    throw new Error(
      "Twitter app is not attached to a Project. In the developer portal, create a new Project and create a new app inside it, then regenerate the Bearer Token."
    );
  }
  if (!userRes.ok) {
    throw new Error(`Twitter API error: ${await userRes.text()}`);
  }

  const userData = (await userRes.json()) as {
    data?: { id: string };
    errors?: { detail: string }[];
  };
  if (userData.errors?.length) throw new Error(userData.errors[0].detail);
  if (!userData.data?.id) throw new Error(`Twitter user @${username} not found.`);
  const userId = userData.data.id;

  // Fetch tweets page by page (max 100 per request)
  const tweets: string[] = [];
  let nextToken: string | undefined;

  while (tweets.length < maxTweets) {
    const count = Math.max(5, Math.min(maxTweets - tweets.length, 100));
    const params = new URLSearchParams({
      max_results: String(count),
      "tweet.fields": "created_at,text",
      exclude: "retweets,replies",
    });
    if (nextToken) params.set("pagination_token", nextToken);

    const timelineRes = await fetch(
      `https://api.twitter.com/2/users/${userId}/tweets?${params.toString()}`,
      { headers: { Authorization: `Bearer ${bearerToken}` } }
    );

    if (timelineRes.status === 402) {
      throw new Error(
        "Twitter API credits depleted. Upgrade to the Basic plan ($100/mo) at developer.twitter.com/en/portal/products, or use the \"By URL\" tab to import tweets for free."
      );
    }
    if (!timelineRes.ok) {
      throw new Error(`Twitter API error fetching tweets: ${await timelineRes.text()}`);
    }

    const data = (await timelineRes.json()) as {
      data?: { text: string; created_at?: string }[];
      meta?: { next_token?: string };
      errors?: { detail: string }[];
    };
    if (data.errors?.length) throw new Error(data.errors[0].detail);

    const batch = data.data ?? [];
    for (const tweet of batch) {
      const text = (tweet.text ?? "").replace(/\0/g, "").trim();
      if (!text) continue;
      const date = tweet.created_at ? tweet.created_at.slice(0, 10) : "";
      tweets.push(date ? `[${date}] ${text}` : text);
    }

    nextToken = data.meta?.next_token;
    if (!nextToken || batch.length === 0) break;
  }

  if (tweets.length === 0) {
    throw new Error(
      "No tweets found. The account may be private, protected, or have no public tweets."
    );
  }

  return `@${username} tweets\n\n${tweets.join("\n")}`;
}

export async function scrapeTwitterUrls(urls: string[]): Promise<string> {
  const tweets: string[] = [];
  let authorHandle = "";

  for (const rawUrl of urls) {
    const url = rawUrl.trim();
    if (!url) continue;

    // Derive author handle from URL
    if (!authorHandle) {
      const m = url.match(/(?:twitter\.com|x\.com)\/([A-Za-z0-9_]+)\/status/);
      if (m) authorHandle = m[1];
    }

    try {
      const r = await fetch(
        `https://publish.twitter.com/oembed?url=${encodeURIComponent(url)}&omit_script=true`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (!r.ok) continue;

      const data = (await r.json()) as { html: string; author_name?: string };

      // Extract tweet text from the <p> tag
      const textMatch = data.html.match(/<p[^>]*>([\s\S]*?)<\/p>/);
      if (!textMatch) continue;

      const text = textMatch[1]
        .replace(/<a[^>]*>[\s\S]*?<\/a>/g, "")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&mdash;/g, "—")
        .replace(/&nbsp;/g, " ")
        .replace(/\0/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!text) continue;

      // Decode date from Twitter snowflake ID
      const idMatch = url.match(/\/status\/(\d+)/);
      let dateStr = "";
      if (idMatch) {
        const id = BigInt(idMatch[1]);
        const timestampMs = Number(id >> 22n) + 1288834974657;
        dateStr = new Date(timestampMs).toISOString().slice(0, 10);
      }

      tweets.push(dateStr ? `[${dateStr}] ${text}` : text);
    } catch {
      // Skip failed URLs silently
    }
  }

  if (tweets.length === 0) {
    throw new Error(
      "Could not fetch any tweets. Make sure the URLs are valid public tweet links (twitter.com or x.com)."
    );
  }

  const label = authorHandle ? `@${authorHandle}` : "tweets";
  return `${label} tweets\n\n${tweets.join("\n")}`;
}

export async function scrapeYoutube(url: string): Promise<{ title: string; channelName: string; content: string }> {
  const { YoutubeTranscript } = await import("youtube-transcript");

  const videoIdMatch = url.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([a-zA-Z0-9_-]{11})/);
  if (!videoIdMatch) {
    throw new Error("Could not extract YouTube video ID from URL");
  }

  const videoId = videoIdMatch[1];

  // Fetch the real video title and channel name via YouTube's public oEmbed endpoint (no API key required)
  let title = "YouTube Video";
  let channelName = "";
  try {
    const oembedRes = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
    );
    if (oembedRes.ok) {
      const oembed = await oembedRes.json() as { title?: string; author_name?: string };
      if (oembed.title) title = oembed.title;
      if (oembed.author_name) channelName = oembed.author_name;
    }
  } catch {
    // non-fatal — fall back to generic title
  }

  const transcriptItems = await YoutubeTranscript.fetchTranscript(videoId);

  if (!transcriptItems || transcriptItems.length === 0) {
    throw new Error("No transcript available for this YouTube video");
  }

  const content = transcriptItems.map((item) => item.text).join(" ");
  return { title, channelName, content };
}
