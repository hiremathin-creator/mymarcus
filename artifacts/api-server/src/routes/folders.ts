import { Router, type IRouter } from "express";
import { eq, and, isNotNull } from "drizzle-orm";
import { db, foldersTable, documentsTable, documentFolderAssignmentsTable, mentorsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import {
  CreateFolderBody,
  RenameFolderBody,
  RenameFolderParams,
  DeleteFolderParams,
} from "@workspace/api-zod";
import { processAndChunkDocument, scrapeUrl, scrapeYoutube, scrapeTwitterByHandle } from "../lib/ingestion";
import { researchPerson, type ResearchResult } from "../lib/researcher";
import { logger } from "../lib/logger";

const router: IRouter = Router();

type AuthedRequest = { userId: string };

router.get("/folders", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const folders = await db
    .select()
    .from(foldersTable)
    .where(eq(foldersTable.userId, userId))
    .orderBy(foldersTable.createdAt);
  res.json(folders);
});

router.post("/folders", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const parsed = CreateFolderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [folder] = await db
    .insert(foldersTable)
    .values({ userId, name: parsed.data.name.trim() })
    .returning();

  res.status(201).json(folder);
});

router.patch("/folders/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = RenameFolderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = RenameFolderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [folder] = await db
    .update(foldersTable)
    .set({ name: parsed.data.name.trim() })
    .where(and(eq(foldersTable.id, params.data.id), eq(foldersTable.userId, userId)))
    .returning();

  if (!folder) {
    res.status(404).json({ error: "Folder not found" });
    return;
  }

  res.json(folder);
});

router.delete("/folders/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = DeleteFolderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [folder] = await db
    .delete(foldersTable)
    .where(and(eq(foldersTable.id, params.data.id), eq(foldersTable.userId, userId)))
    .returning();

  if (!folder) {
    res.status(404).json({ error: "Folder not found" });
    return;
  }

  res.sendStatus(204);
});

router.post("/folders/:id/research", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = DeleteFolderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [folder] = await db
    .select()
    .from(foldersTable)
    .where(and(eq(foldersTable.id, params.data.id), eq(foldersTable.userId, userId)));

  if (!folder) {
    res.status(404).json({ error: "Folder not found" });
    return;
  }

  const [mentor] = await db
    .select()
    .from(mentorsTable)
    .where(eq(mentorsTable.userId, userId))
    .limit(1);

  if (!mentor) {
    res.status(404).json({ error: "Workspace not found" });
    return;
  }

  const personName: string =
    typeof req.body?.name === "string" && req.body.name.trim()
      ? req.body.name.trim()
      : folder.name;

  const personContext: string | undefined =
    typeof req.body?.context === "string" && req.body.context.trim()
      ? req.body.context.trim()
      : undefined;

  const personContextUrl: string | undefined =
    typeof req.body?.contextUrl === "string" && req.body.contextUrl.trim()
      ? req.body.contextUrl.trim()
      : undefined;

  await db
    .update(foldersTable)
    .set({ researchStatus: "researching" })
    .where(eq(foldersTable.id, folder.id));

  res.status(202).json({ started: true, count: 0 });

  (async () => {
    try {
      const results = await researchPerson(personName, personContext, personContextUrl);
      logger.info({ folderId: folder.id, name: personName, count: results.length }, "Research results ready, starting ingestion");

      for (const result of results) {
        try {
          await ingestResearchResult(result, mentor.id, folder.id, userId);
        } catch (err) {
          logger.warn({ err, url: result.url }, "Failed to ingest research result — skipping");
        }
      }

      logger.info({ folderId: folder.id, name: personName, count: results.length }, "Research ingestion complete");
    } catch (err) {
      logger.error({ err, folderId: folder.id }, "Research background job failed");
    } finally {
      await db
        .update(foldersTable)
        .set({ researchStatus: "idle" })
        .where(eq(foldersTable.id, folder.id));
    }
  })();
});

async function ingestResearchResult(
  result: ResearchResult,
  mentorId: number,
  folderId: number,
  userId: string
): Promise<void> {
  const title = result.title.slice(0, 120);

  let sourceType: "youtube" | "url" | "twitter";
  if (result.type === "youtube") sourceType = "youtube";
  else if (result.type === "twitter") sourceType = "twitter";
  else sourceType = "url";

  // Deduplicate by sourceUrl — skip if already ingested
  const [existing] = await db
    .select({ id: documentsTable.id })
    .from(documentsTable)
    .where(and(eq(documentsTable.mentorId, mentorId), eq(documentsTable.sourceUrl, result.url), isNotNull(documentsTable.sourceUrl)))
    .limit(1);

  if (existing) {
    logger.info({ documentId: existing.id, url: result.url }, "Skipping already-ingested URL");
    return;
  }

  const [doc] = await db
    .insert(documentsTable)
    .values({
      mentorId,
      title,
      sourceType,
      sourceUrl: result.url,
      status: "processing",
      chunkCount: 0,
    })
    .returning();

  await db.insert(documentFolderAssignmentsTable).values({
    userId,
    documentId: doc.id,
    folderId,
    category: null,
  }).onConflictDoNothing();

  if (result.type === "youtube") {
    (async () => {
      try {
        const { content, title: realTitle } = await scrapeYoutube(result.url);
        await db
          .update(documentsTable)
          .set({ title: realTitle.slice(0, 120) })
          .where(eq(documentsTable.id, doc.id));
        await processAndChunkDocument(doc.id, mentorId, `${realTitle}\n\n${content}`);
      } catch (err) {
        logger.error({ err, documentId: doc.id }, "Failed to process YouTube research result");
        await db
          .update(documentsTable)
          .set({ status: "failed", errorMessage: String(err) })
          .where(eq(documentsTable.id, doc.id));
      }
    })();
  } else if (result.type === "twitter") {
    const handleMatch = result.url.match(/(?:twitter\.com|x\.com)\/([A-Za-z0-9_]+)/);
    const handle = handleMatch?.[1];
    if (!handle || handle === "status" || handle === "i") {
      await db
        .update(documentsTable)
        .set({ status: "failed", errorMessage: "Could not extract Twitter handle from URL" })
        .where(eq(documentsTable.id, doc.id));
      return;
    }
    (async () => {
      try {
        const content = await scrapeTwitterByHandle(handle, 100);
        await processAndChunkDocument(doc.id, mentorId, content);
      } catch (err) {
        logger.error({ err, documentId: doc.id }, "Failed to process Twitter research result");
        await db
          .update(documentsTable)
          .set({ status: "failed", errorMessage: String(err) })
          .where(eq(documentsTable.id, doc.id));
      }
    })();
  } else {
    (async () => {
      try {
        // Use Exa-retrieved text if available (from /search with contents), else fall back to scrapeUrl
        const content = result.text?.trim()
          ? result.text
          : await scrapeUrl(result.url);
        await processAndChunkDocument(doc.id, mentorId, `${title}\n\n${content}`);
      } catch (err) {
        logger.error({ err, documentId: doc.id }, "Failed to process URL research result");
        await db
          .update(documentsTable)
          .set({ status: "failed", errorMessage: String(err) })
          .where(eq(documentsTable.id, doc.id));
      }
    })();
  }
}

export default router;
