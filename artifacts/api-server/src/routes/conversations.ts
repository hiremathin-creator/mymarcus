import { Router, type IRouter } from "express";
import { eq, count, sql, and, inArray } from "drizzle-orm";
import {
  db,
  conversationsTable,
  messagesTable,
  mentorsTable,
  documentsTable,
  foldersTable,
  usageTable,
} from "@workspace/db";
import {
  ListConversationsParams,
  CreateConversationParams,
  CreateConversationBody,
  GetConversationParams,
  DeleteConversationParams,
  SendMessageParams,
  SendMessageBody,
} from "@workspace/api-zod";
import { openai } from "@workspace/integrations-openai-ai-server";
import { retrieveRelevantChunks } from "../lib/retriever";
import { logger } from "../lib/logger";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

type AuthedRequest = { userId: string };

async function getMentorForUser(mentorId: number, userId: string) {
  const [mentor] = await db
    .select()
    .from(mentorsTable)
    .where(and(eq(mentorsTable.id, mentorId), eq(mentorsTable.userId, userId)));
  return mentor;
}

router.get("/mentors/:id/conversations", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = ListConversationsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const mentor = await getMentorForUser(params.data.id, userId);
  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const convs = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.mentorId, params.data.id))
    .orderBy(sql`${conversationsTable.createdAt} DESC`);

  if (convs.length === 0) {
    res.json([]);
    return;
  }

  const convIds = convs.map(c => c.id);

  // Batch 1: message counts for all conversations in one query
  const msgCounts = await db
    .select({ conversationId: messagesTable.conversationId, count: count() })
    .from(messagesTable)
    .where(inArray(messagesTable.conversationId, convIds))
    .groupBy(messagesTable.conversationId);

  const msgCountMap = new Map(msgCounts.map(r => [r.conversationId, Number(r.count)]));

  // Batch 2: all cited people across all conversations in one query
  const peopleResult = await db.execute(sql`
    SELECT DISTINCT m.conversation_id AS "conversationId", f.id AS "folderId", f.name
    FROM ${messagesTable} m
    CROSS JOIN LATERAL JSONB_ARRAY_ELEMENTS(m.sources) AS src
    JOIN document_folder_assignments dfa
      ON dfa.document_id = (src->>'documentId')::int
      AND dfa.user_id = ${mentor.userId}
    JOIN ${foldersTable} f ON f.id = dfa.folder_id
    WHERE m.role = 'assistant'
      AND m.conversation_id = ANY(${sql.raw(`ARRAY[${convIds.join(",")}]::int[]`)})
    ORDER BY f.name
  `);

  const peopleMap = new Map<number, { folderId: number; name: string }[]>();
  for (const row of peopleResult.rows as { conversationId: number; folderId: number; name: string }[]) {
    const convId = Number(row.conversationId);
    if (!peopleMap.has(convId)) peopleMap.set(convId, []);
    peopleMap.get(convId)!.push({ folderId: Number(row.folderId), name: String(row.name) });
  }

  const withCounts = convs.map(c => ({
    ...c,
    messageCount: msgCountMap.get(c.id) ?? 0,
    people: peopleMap.get(c.id) ?? [],
  }));

  res.json(withCounts);
});

router.post("/mentors/:id/conversations", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = CreateConversationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = CreateConversationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const mentor = await getMentorForUser(params.data.id, userId);
  if (!mentor) {
    res.status(404).json({ error: "Mentor not found" });
    return;
  }

  const [conv] = await db
    .insert(conversationsTable)
    .values({ mentorId: params.data.id, title: parsed.data.title })
    .returning();

  res.status(201).json({ ...conv, messageCount: 0, people: [] });
});

router.get("/conversations/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = GetConversationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, params.data.id));

  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const mentor = await getMentorForUser(conv.mentorId, userId);
  if (!mentor) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const msgs = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, conv.id))
    .orderBy(messagesTable.createdAt);

  const [docCount] = await db
    .select({ count: count() })
    .from(documentsTable)
    .where(eq(documentsTable.mentorId, conv.mentorId));
  const [convCount] = await db
    .select({ count: count() })
    .from(conversationsTable)
    .where(eq(conversationsTable.mentorId, conv.mentorId));

  res.json({
    ...conv,
    messageCount: msgs.length,
    messages: msgs.map((m) => ({
      ...m,
      sources: Array.isArray(m.sources) ? m.sources : [],
    })),
    mentor: {
      ...mentor,
      documentCount: Number(docCount?.count ?? 0),
      conversationCount: Number(convCount?.count ?? 0),
    },
  });
});

router.delete("/conversations/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = DeleteConversationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, params.data.id));

  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const mentor = await getMentorForUser(conv.mentorId, userId);
  if (!mentor) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  await db.delete(conversationsTable).where(eq(conversationsTable.id, params.data.id));

  res.sendStatus(204);
});

router.post("/conversations/:id/messages", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = SendMessageParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = SendMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, params.data.id));

  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const mentor = await getMentorForUser(conv.mentorId, userId);
  if (!mentor) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  // Save user message
  await db.insert(messagesTable).values({
    conversationId: conv.id,
    role: "user",
    content: parsed.data.content,
    sources: [],
  });

  // RAG: retrieve relevant chunks from uploaded content only
  const relevantChunks = await retrieveRelevantChunks(mentor.id, parsed.data.content, 6);

  // Deduplicate sources by documentId
  const sourcesMap = new Map<number, { documentId: number; documentTitle: string; excerpt: string }>();
  for (const chunk of relevantChunks) {
    if (!sourcesMap.has(chunk.documentId)) {
      sourcesMap.set(chunk.documentId, {
        documentId: chunk.documentId,
        documentTitle: chunk.documentTitle,
        excerpt: chunk.excerpt.slice(0, 300),
      });
    }
  }
  const sources = Array.from(sourcesMap.values());

  // Build context from retrieved chunks
  const contextText = relevantChunks.length > 0
    ? relevantChunks
        .map((c, i) => `[Source ${i + 1}: ${c.documentTitle}]\n${c.excerpt}`)
        .join("\n\n---\n\n")
    : "";

  // Get conversation history
  const history = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, conv.id))
    .orderBy(messagesTable.createdAt)
    .limit(20);

  const systemPrompt = contextText
    ? `You are an AI assistant for MyMarcus. Your sole purpose is to answer questions based strictly on the knowledge base documents provided below. You must not use any general knowledge or outside information — only what is explicitly contained in the provided context.

Rules:
1. Answer ONLY using information found in the provided context passages.
2. If the answer is not clearly supported by the context, say: "I don't have enough information in your knowledge base to answer that confidently."
3. Do not fill in gaps with general knowledge, assumptions, or training data.
4. Be precise and cite the source document when it strengthens the answer.
5. Keep your answer focused and grounded in the evidence provided.

Knowledge Base Context:
${contextText}`
    : `You are an AI assistant for MyMarcus. The user's knowledge base is currently empty — no documents have been uploaded yet.

Respond with: "Your knowledge base is empty. Please upload documents using the 'Add Content' button before asking questions. MyMarcus answers strictly from the content you provide."`;

  const chatMessages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: systemPrompt },
    ...history.slice(0, -1).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
    { role: "user", content: parsed.data.content },
  ];

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let fullResponse = "";
  let tokensIn = 0;
  let tokensOut = 0;

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.4",
      max_completion_tokens: 8192,
      messages: chatMessages,
      stream: true,
      stream_options: { include_usage: true },
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        fullResponse += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
      if (chunk.usage) {
        tokensIn = chunk.usage.prompt_tokens;
        tokensOut = chunk.usage.completion_tokens;
      }
    }

    await db.insert(messagesTable).values({
      conversationId: conv.id,
      role: "assistant",
      content: fullResponse,
      sources,
    });

    const month = new Date().toISOString().slice(0, 7);
    const { userId } = req as typeof req & AuthedRequest;
    db.insert(usageTable)
      .values({ userId, month, questionCount: 1, tokenCountIn: tokensIn, tokenCountOut: tokensOut })
      .onConflictDoUpdate({
        target: [usageTable.userId, usageTable.month],
        set: {
          questionCount: sql`${usageTable.questionCount} + 1`,
          tokenCountIn: sql`${usageTable.tokenCountIn} + ${tokensIn}`,
          tokenCountOut: sql`${usageTable.tokenCountOut} + ${tokensOut}`,
        },
      })
      .catch((err: unknown) => req.log.warn({ err }, "Failed to record usage"));

    res.write(`data: ${JSON.stringify({ done: true, sources })}\n\n`);
  } catch (err) {
    req.log.error({ err }, "Error streaming AI response");
    res.write(`data: ${JSON.stringify({ error: "Failed to generate response" })}\n\n`);
  } finally {
    res.end();
  }
});

export default router;
