import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { createRequire } from "node:module";
import { db, documentsTable, mentorsTable, documentChunksTable } from "@workspace/db";
import {
  IngestTextParams,
  IngestTextBody,
  IngestUrlParams,
  IngestUrlBody,
  IngestYoutubeParams,
  IngestYoutubeBody,
  IngestTwitterParams,
  IngestTwitterBody,
  DeleteDocumentParams,
  ListDocumentsParams,
} from "@workspace/api-zod";
import { processAndChunkDocument, scrapeUrl, scrapeYoutube, scrapeTwitterByHandle, scrapeTwitterUrls } from "../lib/ingestion";
import { logger } from "../lib/logger";
import { requireAuth } from "../middlewares/requireAuth";
import multer from "multer";

const _require = createRequire(import.meta.url);

const router: IRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

type AuthedRequest = { userId: string };

async function getMentorForUser(mentorId: number, userId: string) {
  const [mentor] = await db
    .select()
    .from(mentorsTable)
    .where(and(eq(mentorsTable.id, mentorId), eq(mentorsTable.userId, userId)));
  return mentor;
}

// Split a transcript into segments of at most `maxChars` characters.
// YouTube transcripts from scrapeYoutube() are one long space-delimited string
// with no newlines, so we split at sentence boundaries (". ") and also at "\n"
// for other transcript sources. Any single unit still > maxChars is hard-split
// by character window so no segment ever exceeds the limit.
function splitTranscriptIntoSegments(text: string, maxChars = 15000): string[] {
  if (text.length <= maxChars) return [text];

  // Split after ". " or after "\n", keeping the delimiter with the preceding unit.
  const rawUnits = text.split(/(?<=\. )|(?<=\n)/);

  // Hard fallback: force-split any unit still larger than maxChars.
  const units: string[] = [];
  for (const unit of rawUnits) {
    if (unit.length <= maxChars) {
      units.push(unit);
    } else {
      for (let i = 0; i < unit.length; i += maxChars) {
        units.push(unit.slice(i, i + maxChars));
      }
    }
  }

  // Accumulate units into segments up to maxChars.
  const segments: string[] = [];
  let current = "";
  for (const unit of units) {
    if (current.length + unit.length > maxChars && current.length > 0) {
      segments.push(current);
      current = unit;
    } else {
      current += unit;
    }
  }
  if (current.trim()) segments.push(current);
  return segments;
}

// Diarize a YouTube transcript in batches so long videos (1h+) never time out.
// Each segment is sent as a separate OpenAI call with the same system prompt.
async function diarizeInBatches(
  content: string,
  realTitle: string,
  channelName: string | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  openai: any
): Promise<string> {
  const systemPrompt = `You are a conversation transcript formatter. You will be given a raw YouTube transcript segment and metadata about the video.

Video title: "${realTitle}"${channelName ? `\nChannel: "${channelName}"` : ""}

Using the video title and channel name, identify speakers by their REAL names wherever possible:
- Extract names directly from the title (e.g. "Elon Musk on Lex Fridman Podcast" → speakers are "Elon Musk" and "Lex Fridman")
- If the channel is a known show or podcast, its host is likely one of the speakers
- For solo talks, lectures, or presentations use the presenter's name if identifiable
- When real names cannot be determined, use "Host" and "Guest" — never "Speaker 1" / "Speaker 2"

Format each turn as:
Name: [their words]

Preserve the complete transcript content. Return only the formatted transcript, no other commentary.`;

  const segments = splitTranscriptIntoSegments(content);
  if (segments.length === 1) {
    const result = await openai.chat.completions.create({
      model: "gpt-5-mini",
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: segments[0] }],
    });
    return result.choices[0]?.message?.content?.trim() ?? content;
  }

  logger.info({ segmentCount: segments.length, totalChars: content.length }, "Diarizing transcript in batches");
  const diarizedSegments: string[] = [];
  for (const segment of segments) {
    const result = await openai.chat.completions.create({
      model: "gpt-5-mini",
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: segment }],
    });
    diarizedSegments.push(result.choices[0]?.message?.content?.trim() ?? segment);
  }
  return diarizedSegments.join("\n\n");
}

router.get("/mentors/:id/documents", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = ListDocumentsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const mentor = await getMentorForUser(params.data.id, userId);
  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const docs = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.mentorId, params.data.id))
    .orderBy(documentsTable.createdAt);

  res.json(docs.map((d) => ({ ...d, chunkCount: d.chunkCount ?? 0 })));
});

router.post("/mentors/:id/documents", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = IngestTextParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = IngestTextBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const mentor = await getMentorForUser(params.data.id, userId);
  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const [doc] = await db
    .insert(documentsTable)
    .values({
      mentorId: params.data.id,
      title: parsed.data.title,
      sourceType: "text",
      sourceUrl: null,
      status: "processing",
      chunkCount: 0,
    })
    .returning();

  res.status(201).json({ ...doc, chunkCount: 0 });

  processAndChunkDocument(doc.id, doc.mentorId, parsed.data.content).catch((err) => {
    logger.error({ err, documentId: doc.id }, "Failed to process text document");
  });
});

router.post("/mentors/:id/ingest/url", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = IngestUrlParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = IngestUrlBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const mentor = await getMentorForUser(params.data.id, userId);
  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  let title = parsed.data.title ?? parsed.data.url;
  if (title.length > 120) title = title.slice(0, 120);

  const [doc] = await db
    .insert(documentsTable)
    .values({
      mentorId: params.data.id,
      title,
      sourceType: "url",
      sourceUrl: parsed.data.url,
      status: "processing",
      chunkCount: 0,
    })
    .returning();

  res.status(201).json({ ...doc, chunkCount: 0 });

  (async () => {
    try {
      const content = await scrapeUrl(parsed.data.url);
      await processAndChunkDocument(doc.id, doc.mentorId, content);
    } catch (err) {
      logger.error({ err, documentId: doc.id }, "Failed to scrape URL");
      await db
        .update(documentsTable)
        .set({ status: "failed", errorMessage: String(err) })
        .where(eq(documentsTable.id, doc.id));
    }
  })();
});

router.post("/mentors/:id/ingest/youtube", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = IngestYoutubeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = IngestYoutubeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const mentor = await getMentorForUser(params.data.id, userId);
  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  let title = parsed.data.title ?? `YouTube: ${parsed.data.url}`;
  if (title.length > 120) title = title.slice(0, 120);

  const [doc] = await db
    .insert(documentsTable)
    .values({
      mentorId: params.data.id,
      title,
      sourceType: "youtube",
      sourceUrl: parsed.data.url,
      status: "processing",
      chunkCount: 0,
    })
    .returning();

  res.status(201).json({ ...doc, chunkCount: 0 });

  (async () => {
    try {
      const { content, title: realTitle, channelName } = await scrapeYoutube(parsed.data.url);

      // Backfill the document with the real YouTube video title
      await db
        .update(documentsTable)
        .set({ title: realTitle.slice(0, 120) })
        .where(eq(documentsTable.id, doc.id));

      const { openai } = await import("@workspace/integrations-openai-ai-server");
      const diarized = await diarizeInBatches(content, realTitle, channelName, openai);

      await processAndChunkDocument(doc.id, doc.mentorId, `${title}\n\n${diarized}`);
    } catch (err) {
      logger.error({ err, documentId: doc.id }, "Failed to process YouTube transcript");
      await db
        .update(documentsTable)
        .set({ status: "failed", errorMessage: String(err) })
        .where(eq(documentsTable.id, doc.id));
    }
  })();
});

router.post("/mentors/:id/ingest/twitter", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = IngestTwitterParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = IngestTwitterBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const mentor = await getMentorForUser(params.data.id, userId);
  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const { handle, maxTweets, urls } = parsed.data;
  const useHandle = typeof handle === "string" && handle.trim().length > 0;
  const useUrls = Array.isArray(urls) && urls.length > 0;

  if (!useHandle && !useUrls) {
    res.status(400).json({ error: "Provide either a Twitter handle or a list of tweet URLs." });
    return;
  }

  let title: string;
  let sourceUrl: string;

  if (useHandle) {
    const username = handle!.replace(/^@/, "").trim();
    title = `@${username} tweets`;
    sourceUrl = `https://twitter.com/${username}`;
  } else {
    const handleMatch = urls![0].match(/(?:twitter\.com|x\.com)\/([A-Za-z0-9_]+)\/status/);
    const authorHandle = handleMatch ? handleMatch[1] : "tweets";
    title = `@${authorHandle} tweets`;
    sourceUrl = `https://twitter.com/${authorHandle}`;
  }

  const [doc] = await db
    .insert(documentsTable)
    .values({
      mentorId: params.data.id,
      title,
      sourceType: "twitter",
      sourceUrl,
      status: "processing",
      chunkCount: 0,
    })
    .returning();

  res.status(201).json({ ...doc, chunkCount: 0 });

  (async () => {
    try {
      const content = useHandle
        ? await scrapeTwitterByHandle(handle!.replace(/^@/, "").trim(), maxTweets ?? 200)
        : await scrapeTwitterUrls(urls!.map((u) => u.trim()).filter(Boolean));
      await processAndChunkDocument(doc.id, doc.mentorId, content);
    } catch (err) {
      logger.error({ err, documentId: doc.id }, "Failed to scrape/process Twitter content");
      await db
        .update(documentsTable)
        .set({ status: "failed", errorMessage: err instanceof Error ? err.message : String(err) })
        .where(eq(documentsTable.id, doc.id));
    }
  })();
});

router.post("/mentors/:id/ingest/file", requireAuth, upload.single("file"), async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const mentorId = parseInt(rawId, 10);
  if (isNaN(mentorId)) {
    res.status(400).json({ error: "Invalid mentor id" });
    return;
  }

  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }

  const mentor = await getMentorForUser(mentorId, userId);
  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const originalName = file.originalname;
  let title = originalName.replace(/\.[^.]+$/, "").slice(0, 120) || originalName;
  const rawTitle = req.body?.title;
  const customTitle = Array.isArray(rawTitle) ? String(rawTitle[0] ?? "").trim() : typeof rawTitle === "string" ? rawTitle.trim() : "";
  if (customTitle) title = customTitle.slice(0, 120);

  const [doc] = await db
    .insert(documentsTable)
    .values({
      mentorId,
      title,
      sourceType: "text",
      sourceUrl: null,
      status: "processing",
      chunkCount: 0,
    })
    .returning();

  res.status(201).json({ ...doc, chunkCount: 0 });

  (async () => {
    try {
      let content = "";
      const mime = file.mimetype.toLowerCase();
      const ext = originalName.split(".").pop()?.toLowerCase() ?? "";

      if (mime === "application/pdf" || ext === "pdf") {
        const pdfParse: (buf: Buffer) => Promise<{ text: string }> = _require("pdf-parse");
        const result = await pdfParse(file.buffer);
        content = result.text.replace(/\0/g, "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
      } else {
        content = file.buffer.toString("utf-8").replace(/\0/g, "");
      }

      if (!content.trim()) throw new Error("Could not extract text from file");
      await processAndChunkDocument(doc.id, mentorId, `${title}\n\n${content}`);
    } catch (err) {
      logger.error({ err, documentId: doc.id }, "Failed to process uploaded file");
      await db
        .update(documentsTable)
        .set({ status: "failed", errorMessage: String(err) })
        .where(eq(documentsTable.id, doc.id));
    }
  })();
});

// INVARIANT: audio documents MUST be stored with sourceType="audio" AND isAudioRecording=true.
// These two fields must always be set together — the DB enforces this via the
// "audio_recording_type_invariant" CHECK constraint (see lib/db/src/schema/documents.ts).
// If you add a new upload path for audio, copy this pattern exactly. Never use
// sourceType="text" for audio recordings (that was the original bug requiring the backfill).
router.post("/mentors/:id/ingest/audio", requireAuth, upload.single("audio"), async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const mentorId = parseInt(String(req.params.id), 10);
  if (isNaN(mentorId)) { res.status(400).json({ error: "Invalid mentor id" }); return; }

  const file = req.file;
  if (!file) { res.status(400).json({ error: "No audio file uploaded" }); return; }

  const isAudio = file.mimetype.startsWith("audio/");
  if (!isAudio) { res.status(400).json({ error: "Uploaded file is not an audio recording" }); return; }

  const mentor = await getMentorForUser(mentorId, userId);
  if (!mentor) { res.status(404).json({ error: "Mentor not found" }); return; }

  const rawTitle = req.body?.title;
  const customTitle = Array.isArray(rawTitle) ? String(rawTitle[0] ?? "").trim() : typeof rawTitle === "string" ? rawTitle.trim() : "";
  const title = (customTitle || `Recording ${new Date().toLocaleDateString()}`).slice(0, 120);

  // Both sourceType="audio" and isAudioRecording=true are required together.
  // Omitting or changing either will violate the DB check constraint above.
  const [doc] = await db
    .insert(documentsTable)
    .values({ mentorId, title, sourceType: "audio", sourceUrl: null, status: "processing", chunkCount: 0, isAudioRecording: true })
    .returning();

  res.status(201).json({ ...doc, chunkCount: 0 });

  (async () => {
    try {
      const { openai } = await import("@workspace/integrations-openai-ai-server");

      const audioFile = new File([file.buffer as unknown as Uint8Array<ArrayBuffer>], file.originalname || "recording.webm", { type: file.mimetype || "audio/webm" });
      const transcriptionResult = await openai.audio.transcriptions.create({
        file: audioFile,
        model: "gpt-4o-mini-transcribe",
        response_format: "json",
      });

      const transcription = transcriptionResult.text;
      if (!transcription || !transcription.trim()) throw new Error("No speech detected in the recording");

      const diarization = await openai.chat.completions.create({
        model: "gpt-5-mini",
        messages: [
          {
            role: "system",
            content: `You are a conversation transcript formatter. You will be given a raw audio transcript and the recording title.

Recording title: "${title}"

Using the recording title, identify speakers by their REAL names wherever possible:
- Extract names directly from the title (e.g. "Interview with Sam Altman" → speakers are "Sam Altman" and the interviewer)
- For interviews, the second speaker is the interviewer — use their name if present in the title
- For solo recordings, lectures, or monologues, use the presenter's name if identifiable from the title
- When real names cannot be determined, use "Interviewer" and "Speaker" — never "Speaker 1" / "Speaker 2"

Format each turn as:
Name: [their words]

Preserve the complete transcript content. Return only the formatted transcript, no other commentary.`,
          },
          { role: "user", content: String(transcription) },
        ],
      });

      const formatted = diarization.choices[0]?.message?.content?.trim() ?? String(transcription);
      const content = `${title}\n\n${formatted}`;
      await processAndChunkDocument(doc.id, mentorId, content);
    } catch (err) {
      logger.error({ err, documentId: doc.id }, "Failed to transcribe audio");
      await db
        .update(documentsTable)
        .set({ status: "failed", errorMessage: String(err) })
        .where(eq(documentsTable.id, doc.id));
    }
  })();
});

router.post("/documents/:id/reprocess-audio", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid document id" }); return; }

  const [doc] = await db.select().from(documentsTable).where(eq(documentsTable.id, id));
  if (!doc) { res.status(404).json({ error: "Document not found" }); return; }

  const mentor = await getMentorForUser(doc.mentorId, userId);
  if (!mentor) { res.status(403).json({ error: "Forbidden" }); return; }

  // Gate on the explicit isAudioRecording flag — set by the audio ingest route
  // for new recordings, and populated for legacy recordings via post-merge migration.
  if (!doc.isAudioRecording) {
    res.status(400).json({ error: "Document is not an audio recording" }); return;
  }

  // Mark as processing immediately so the UI reflects the change
  await db.update(documentsTable).set({ status: "processing" }).where(eq(documentsTable.id, id));
  res.status(202).json({ status: "processing" });

  (async () => {
    try {
      // Step 1: read old chunks first — they remain untouched until new ones are ready
      const oldChunks = await db
        .select({ content: documentChunksTable.content, chunkIndex: documentChunksTable.chunkIndex })
        .from(documentChunksTable)
        .where(eq(documentChunksTable.documentId, id))
        .orderBy(documentChunksTable.chunkIndex);

      const storedText = oldChunks.map(c => c.content).join("\n\n");
      if (!storedText.trim()) throw new Error("No stored content to re-diarize");

      // Step 2: run diarization — slow external call, old chunks still safe in DB
      const { openai } = await import("@workspace/integrations-openai-ai-server");
      const diarization = await openai.chat.completions.create({
        model: "gpt-5-mini",
        messages: [
          {
            role: "system",
            content: `You are a conversation transcript formatter. You will be given a raw audio transcript and the recording title.

Recording title: "${doc.title}"

Using the recording title, identify speakers by their REAL names wherever possible:
- Extract names directly from the title (e.g. "Interview with Sam Altman" → speakers are "Sam Altman" and the interviewer)
- For interviews, the second speaker is the interviewer — use their name if present in the title
- For solo recordings, lectures, or monologues, use the presenter's name if identifiable from the title
- When real names cannot be determined, use "Interviewer" and "Speaker" — never "Speaker 1" / "Speaker 2"

Format each turn as:
Name: [their words]

Preserve the complete transcript content. Return only the formatted transcript, no other commentary.`,
          },
          { role: "user", content: storedText },
        ],
      });

      const reDiarized = diarization.choices[0]?.message?.content?.trim() ?? storedText;
      const newContent = `${doc.title}\n\n${reDiarized}`;

      // Step 3: pre-compute new chunks while old ones are still in DB
      const { chunkText } = await import("../lib/chunker.js");
      const newChunkTexts = chunkText(newContent);
      if (newChunkTexts.length === 0) throw new Error("Re-diarized content produced no chunks");

      // Step 4: atomic swap — delete old + insert new in one transaction
      // If this fails, old chunks are rolled back and remain intact
      await db.transaction(async (tx) => {
        await tx.delete(documentChunksTable).where(eq(documentChunksTable.documentId, id));
        await tx.insert(documentChunksTable).values(
          newChunkTexts.map((content, idx) => ({
            documentId: id,
            mentorId: doc.mentorId,
            content,
            chunkIndex: idx,
          }))
        );
        await tx
          .update(documentsTable)
          .set({ status: "ready", chunkCount: newChunkTexts.length })
          .where(eq(documentsTable.id, id));
      });
    } catch (err) {
      logger.error({ err, documentId: id }, "Failed to reprocess audio transcript");
      await db.update(documentsTable).set({ status: "failed", errorMessage: String(err) }).where(eq(documentsTable.id, id));
    }
  })();
});

router.get("/documents/:id/chunks", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid document id" }); return; }

  const [doc] = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.id, id));

  if (!doc) { res.status(404).json({ error: "Document not found" }); return; }

  const mentor = await getMentorForUser(doc.mentorId, userId);
  if (!mentor) { res.status(403).json({ error: "Forbidden" }); return; }

  const chunks = await db
    .select({ id: documentChunksTable.id, content: documentChunksTable.content, chunkIndex: documentChunksTable.chunkIndex })
    .from(documentChunksTable)
    .where(eq(documentChunksTable.documentId, id))
    .orderBy(documentChunksTable.chunkIndex);

  res.json({ chunks });
});

router.post("/documents/:id/reprocess", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid document id" }); return; }

  const [doc] = await db.select().from(documentsTable).where(eq(documentsTable.id, id));
  if (!doc) { res.status(404).json({ error: "Document not found" }); return; }

  const mentor = await getMentorForUser(doc.mentorId, userId);
  if (!mentor) { res.status(403).json({ error: "Forbidden" }); return; }

  if (!doc.sourceUrl || !["youtube", "url", "twitter"].includes(doc.sourceType)) {
    res.status(400).json({ error: "Only YouTube, URL, and Twitter documents can be retried" }); return;
  }

  // Mark as processing immediately so the UI reflects the change
  await db.update(documentsTable).set({ status: "processing", errorMessage: null }).where(eq(documentsTable.id, id));
  res.status(202).json({ status: "processing" });

  if (doc.sourceType === "url") {
    (async () => {
      try {
        await db.delete(documentChunksTable).where(eq(documentChunksTable.documentId, id));
        const content = await scrapeUrl(doc.sourceUrl!);
        await processAndChunkDocument(id, doc.mentorId, content);
      } catch (err) {
        logger.error({ err, documentId: id }, "Failed to retry URL scrape");
        await db.update(documentsTable).set({ status: "failed", errorMessage: String(err) }).where(eq(documentsTable.id, id));
      }
    })();
    return;
  }

  if (doc.sourceType === "twitter") {
    (async () => {
      try {
        await db.delete(documentChunksTable).where(eq(documentChunksTable.documentId, id));
        const handleMatch = doc.sourceUrl!.match(/(?:twitter\.com|x\.com)\/([A-Za-z0-9_]+)/);
        const handle = handleMatch ? handleMatch[1] : null;
        if (!handle) throw new Error("Could not extract Twitter handle from stored URL");
        const content = await scrapeTwitterByHandle(handle, 200);
        await processAndChunkDocument(id, doc.mentorId, content);
      } catch (err) {
        logger.error({ err, documentId: id }, "Failed to retry Twitter scrape");
        await db.update(documentsTable).set({ status: "failed", errorMessage: String(err) }).where(eq(documentsTable.id, id));
      }
    })();
    return;
  }

  (async () => {
    try {
      // Delete existing chunks so we don't accumulate duplicates
      await db.delete(documentChunksTable).where(eq(documentChunksTable.documentId, id));

      const { content, title: realTitle, channelName } = await scrapeYoutube(doc.sourceUrl!);

      await db.update(documentsTable).set({ title: realTitle.slice(0, 120) }).where(eq(documentsTable.id, id));

      const { openai } = await import("@workspace/integrations-openai-ai-server");
      const diarized = await diarizeInBatches(content, realTitle, channelName, openai);

      await processAndChunkDocument(id, doc.mentorId, `${realTitle}\n\n${diarized}`);
    } catch (err) {
      logger.error({ err, documentId: id }, "Failed to reprocess YouTube transcript");
      await db.update(documentsTable).set({ status: "failed", errorMessage: String(err) }).where(eq(documentsTable.id, id));
    }
  })();
});

router.delete("/documents/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = DeleteDocumentParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [doc] = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.id, params.data.id));

  if (!doc) { res.status(404).json({ error: "Document not found" }); return; }

  const mentor = await getMentorForUser(doc.mentorId, userId);
  if (!mentor) { res.status(403).json({ error: "Forbidden" }); return; }

  await db.delete(documentsTable).where(eq(documentsTable.id, params.data.id));

  res.sendStatus(204);
});

export default router;
