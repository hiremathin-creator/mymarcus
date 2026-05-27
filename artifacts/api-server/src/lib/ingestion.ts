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

export async function scrapeTwitter(handle: string, maxTweets = 200): Promise<string> {
  const rawToken = process.env.TWITTER_BEARER_TOKEN;
  if (!rawToken) {
    throw new Error("Twitter API bearer token is not configured. Add TWITTER_BEARER_TOKEN to your secrets.");
  }
  // Try the token as-is first; if it looks URL-encoded (contains %XX), also try decoded
  const candidates: string[] = [rawToken];
  if (/%[0-9A-Fa-f]{2}/.test(rawToken)) {
    try { candidates.push(decodeURIComponent(rawToken)); } catch { /* ignore */ }
  }

  let bearerToken = rawToken;
  for (const candidate of candidates) {
    const probe = await fetch("https://api.twitter.com/2/users/by/username/twitter", {
      headers: { Authorization: `Bearer ${candidate}` },
    });
    if (probe.status !== 401) { bearerToken = candidate; break; }
  }
  if (!bearerToken) throw new Error("TWITTER_BEARER_TOKEN is invalid. Please regenerate it from the Twitter Developer Portal.");

  const username = handle.replace(/^@/, "").trim();
  if (!username) throw new Error("Invalid Twitter handle");

  // Step 1: resolve username → user ID
  const userRes = await fetch(
    `https://api.twitter.com/2/users/by/username/${encodeURIComponent(username)}`,
    { headers: { Authorization: `Bearer ${bearerToken}` } }
  );
  if (!userRes.ok) {
    const body = await userRes.text();
    throw new Error(`Twitter API error looking up user: ${body}`);
  }
  const userData = (await userRes.json()) as { data?: { id: string }; errors?: { detail: string }[] };
  if (userData.errors?.length) throw new Error(userData.errors[0].detail);
  if (!userData.data?.id) throw new Error(`Twitter user @${username} not found.`);
  const userId = userData.data.id;

  // Step 2: fetch tweets page by page (max 100 per request)
  const tweets: string[] = [];
  let nextToken: string | undefined;

  while (tweets.length < maxTweets) {
    const remaining = maxTweets - tweets.length;
    const count = Math.min(remaining, 100);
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
    if (!timelineRes.ok) {
      const body = await timelineRes.text();
      throw new Error(`Twitter API error fetching tweets: ${body}`);
    }
    const timelineData = (await timelineRes.json()) as {
      data?: { text: string; created_at?: string }[];
      meta?: { next_token?: string; result_count?: number };
      errors?: { detail: string }[];
    };
    if (timelineData.errors?.length) throw new Error(timelineData.errors[0].detail);

    const batch = timelineData.data ?? [];
    for (const tweet of batch) {
      const text = (tweet.text ?? "").replace(/\0/g, "").trim();
      if (!text) continue;
      const date = tweet.created_at ? tweet.created_at.slice(0, 10) : "";
      tweets.push(date ? `[${date}] ${text}` : text);
    }

    nextToken = timelineData.meta?.next_token;
    if (!nextToken || batch.length === 0) break;
  }

  if (tweets.length === 0) {
    throw new Error(
      "No tweets found. The account may be private, protected, or have no public tweets."
    );
  }

  return `@${username} tweets\n\n${tweets.join("\n")}`;
}

export async function scrapeYoutube(url: string): Promise<{ title: string; content: string }> {
  const { YoutubeTranscript } = await import("youtube-transcript");

  const videoIdMatch = url.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([a-zA-Z0-9_-]{11})/);
  if (!videoIdMatch) {
    throw new Error("Could not extract YouTube video ID from URL");
  }

  const videoId = videoIdMatch[1];
  const transcriptItems = await YoutubeTranscript.fetchTranscript(videoId);

  if (!transcriptItems || transcriptItems.length === 0) {
    throw new Error("No transcript available for this YouTube video");
  }

  const content = transcriptItems.map((item) => item.text).join(" ");
  return {
    title: `YouTube: ${url}`,
    content,
  };
}
