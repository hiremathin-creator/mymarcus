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
