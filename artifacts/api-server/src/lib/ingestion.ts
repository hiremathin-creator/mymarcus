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
  const { Scraper } = await import("agent-twitter-client");
  const scraper = new Scraper();
  const username = handle.replace(/^@/, "").trim();
  if (!username) throw new Error("Invalid Twitter handle");

  const tweets: string[] = [];
  for await (const tweet of scraper.getTweets(username, maxTweets)) {
    if (tweet.isRetweet) continue;
    const text = (tweet.text ?? "").replace(/\0/g, "").trim();
    if (!text) continue;
    const date = tweet.timeParsed
      ? tweet.timeParsed.toISOString().slice(0, 10)
      : "";
    tweets.push(date ? `[${date}] ${text}` : text);
  }

  if (tweets.length === 0) {
    throw new Error(
      "No tweets found. The account may be private, not exist, or have no public tweets."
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
