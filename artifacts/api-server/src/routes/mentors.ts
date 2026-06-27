import { Router, type IRouter } from "express";
import { eq, sql, count, and } from "drizzle-orm";
import {
  db,
  mentorsTable,
  documentsTable,
  conversationsTable,
  documentChunksTable,
  messagesTable,
  foldersTable,
} from "@workspace/db";
import {
  CreateMentorBody,
  UpdateMentorBody,
  GetMentorParams,
  UpdateMentorParams,
  DeleteMentorParams,
  GetMentorStatsParams,
  GetMentorRecentActivityParams,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

type AuthedRequest = { userId: string };

router.get("/mentors", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const mentors = await db.select().from(mentorsTable)
    .where(eq(mentorsTable.userId, userId))
    .orderBy(mentorsTable.createdAt);

  const withCounts = await Promise.all(
    mentors.map(async (m) => {
      const [docCount] = await db
        .select({ count: count() })
        .from(documentsTable)
        .where(eq(documentsTable.mentorId, m.id));
      const [convCount] = await db
        .select({ count: count() })
        .from(conversationsTable)
        .where(eq(conversationsTable.mentorId, m.id));
      return {
        ...m,
        documentCount: Number(docCount?.count ?? 0),
        conversationCount: Number(convCount?.count ?? 0),
      };
    })
  );

  res.json(withCounts);
});

router.post("/mentors", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const parsed = CreateMentorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [mentor] = await db
    .insert(mentorsTable)
    .values({
      userId,
      name: parsed.data.name,
      description: parsed.data.description,
      imageUrl: parsed.data.imageUrl ?? null,
    })
    .returning();

  res.status(201).json({ ...mentor, documentCount: 0, conversationCount: 0 });
});

router.get("/mentors/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = GetMentorParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [mentor] = await db
    .select()
    .from(mentorsTable)
    .where(and(eq(mentorsTable.id, params.data.id), eq(mentorsTable.userId, userId)));

  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const [docCount] = await db
    .select({ count: count() })
    .from(documentsTable)
    .where(eq(documentsTable.mentorId, mentor.id));
  const [convCount] = await db
    .select({ count: count() })
    .from(conversationsTable)
    .where(eq(conversationsTable.mentorId, mentor.id));

  res.json({
    ...mentor,
    documentCount: Number(docCount?.count ?? 0),
    conversationCount: Number(convCount?.count ?? 0),
  });
});

router.patch("/mentors/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = UpdateMentorParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateMentorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const updateData: Partial<typeof mentorsTable.$inferInsert> = {};
  if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
  if (parsed.data.description !== undefined) updateData.description = parsed.data.description;
  if (parsed.data.imageUrl !== undefined) updateData.imageUrl = parsed.data.imageUrl ?? null;

  const [mentor] = await db
    .update(mentorsTable)
    .set(updateData)
    .where(and(eq(mentorsTable.id, params.data.id), eq(mentorsTable.userId, userId)))
    .returning();

  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const [docCount] = await db
    .select({ count: count() })
    .from(documentsTable)
    .where(eq(documentsTable.mentorId, mentor.id));
  const [convCount] = await db
    .select({ count: count() })
    .from(conversationsTable)
    .where(eq(conversationsTable.mentorId, mentor.id));

  res.json({
    ...mentor,
    documentCount: Number(docCount?.count ?? 0),
    conversationCount: Number(convCount?.count ?? 0),
  });
});

router.delete("/mentors/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = DeleteMentorParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [mentor] = await db
    .delete(mentorsTable)
    .where(and(eq(mentorsTable.id, params.data.id), eq(mentorsTable.userId, userId)))
    .returning();

  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  res.sendStatus(204);
});

router.get("/mentors/:id/stats", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = GetMentorStatsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [mentor] = await db
    .select()
    .from(mentorsTable)
    .where(and(eq(mentorsTable.id, params.data.id), eq(mentorsTable.userId, userId)));

  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const [docCountRow] = await db
    .select({ count: count() })
    .from(documentsTable)
    .where(eq(documentsTable.mentorId, mentor.id));

  const [chunkCountRow] = await db
    .select({ count: count() })
    .from(documentChunksTable)
    .where(eq(documentChunksTable.mentorId, mentor.id));

  const [convCountRow] = await db
    .select({ count: count() })
    .from(conversationsTable)
    .where(eq(conversationsTable.mentorId, mentor.id));

  const convIds = await db
    .select({ id: conversationsTable.id })
    .from(conversationsTable)
    .where(eq(conversationsTable.mentorId, mentor.id));

  let messageCount = 0;
  if (convIds.length > 0) {
    const ids = convIds.map((c) => c.id);
    const [msgCountRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(messagesTable)
      .where(sql`${messagesTable.conversationId} = ANY(${sql.raw(`ARRAY[${ids.join(",")}]::integer[]`)})`);
    messageCount = Number(msgCountRow?.count ?? 0);
  }

  const sourceTypeDocs = await db
    .select({ sourceType: documentsTable.sourceType, count: count() })
    .from(documentsTable)
    .where(eq(documentsTable.mentorId, mentor.id))
    .groupBy(documentsTable.sourceType);

  res.json({
    mentorId: mentor.id,
    documentCount: Number(docCountRow?.count ?? 0),
    chunkCount: Number(chunkCountRow?.count ?? 0),
    conversationCount: Number(convCountRow?.count ?? 0),
    messageCount,
    sourceTypes: sourceTypeDocs.map((r) => ({
      sourceType: r.sourceType,
      count: Number(r.count),
    })),
  });
});

router.get("/mentors/:id/recent-activity", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = GetMentorRecentActivityParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [mentor] = await db
    .select()
    .from(mentorsTable)
    .where(and(eq(mentorsTable.id, params.data.id), eq(mentorsTable.userId, userId)));

  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const recentDocs = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.mentorId, mentor.id))
    .orderBy(sql`${documentsTable.createdAt} DESC`)
    .limit(5);

  const recentConvs = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.mentorId, mentor.id))
    .orderBy(sql`${conversationsTable.createdAt} DESC`)
    .limit(5);

  const convWithCounts = await Promise.all(
    recentConvs.map(async (c) => {
      const [msgCount] = await db
        .select({ count: count() })
        .from(messagesTable)
        .where(eq(messagesTable.conversationId, c.id));

      const peopleResult = await db.execute(sql`
        SELECT DISTINCT f.id AS "folderId", f.name
        FROM ${messagesTable} m
        CROSS JOIN LATERAL JSONB_ARRAY_ELEMENTS(m.sources) AS src
        JOIN document_folder_assignments dfa
          ON dfa.document_id = (src->>'documentId')::int
          AND dfa.user_id = ${mentor.userId}
        JOIN ${foldersTable} f ON f.id = dfa.folder_id
        WHERE m.role = 'assistant'
          AND m.conversation_id = ${c.id}
        ORDER BY f.name
      `);

      const people = (peopleResult.rows as { folderId: number; name: string }[]).map(r => ({
        folderId: Number(r.folderId),
        name: String(r.name),
      }));

      return { ...c, messageCount: Number(msgCount?.count ?? 0), people };
    })
  );

  res.json({
    recentDocuments: recentDocs.map((d) => ({ ...d, chunkCount: d.chunkCount ?? 0 })),
    recentConversations: convWithCounts,
  });
});

export default router;
