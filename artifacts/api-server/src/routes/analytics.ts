import { Router, type IRouter } from "express";
import { eq, sql, and, gte } from "drizzle-orm";
import {
  db,
  foldersTable,
  conversationsTable,
  messagesTable,
  mentorsTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

type AuthedRequest = { userId: string };

router.get("/analytics", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;

  const sinceRaw = req.query.since as string | undefined;
  const sinceDate = sinceRaw ? new Date(sinceRaw) : null;

  const [mentor] = await db
    .select({ id: mentorsTable.id })
    .from(mentorsTable)
    .where(eq(mentorsTable.userId, userId))
    .limit(1);

  if (!mentor) {
    res.json({
      topPeople: [],
      recentQuestions: [],
      totalConversations: 0,
      totalDocuments: 0,
    });
    return;
  }

  const mentorId = mentor.id;

  // Build date filter fragment used in raw SQL blocks
  const sinceFilter = sinceDate
    ? sql` AND c.created_at >= ${sinceDate.toISOString()}`
    : sql``;

  const sinceMessageFilter = sinceDate
    ? sql` AND m.created_at >= ${sinceDate.toISOString()}`
    : sql``;

  // Top people: ranked by docCount desc, then convCount desc.
  // convCount = distinct conversations that cited at least one document assigned to this folder.
  const topPeopleResult = await db.execute(sql`
    SELECT
      f.id AS folder_id,
      f.name,
      COUNT(DISTINCT dfa.document_id)::int AS doc_count,
      COUNT(DISTINCT CASE WHEN d.status = 'ready' THEN dfa.document_id END)::int AS ready_count,
      COUNT(DISTINCT c.id)::int AS conv_count
    FROM ${foldersTable} f
    LEFT JOIN document_folder_assignments dfa
      ON dfa.folder_id = f.id AND dfa.user_id = ${userId}
    LEFT JOIN documents d
      ON d.id = dfa.document_id
    LEFT JOIN ${messagesTable} m
      ON m.role = 'assistant'
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(m.sources) AS elem
        WHERE (elem->>'documentId')::int = dfa.document_id
      )
    LEFT JOIN ${conversationsTable} c
      ON c.id = m.conversation_id AND c.mentor_id = ${mentorId}
      ${sinceFilter}
    WHERE f.user_id = ${userId}
    GROUP BY f.id, f.name
    ORDER BY doc_count DESC, conv_count DESC
  `);

  // Most popular questions: group by exact question text, rank by ask count desc.
  // Include the most recent conversation link for each unique question.
  // Also collect distinct people (folders) whose documents were cited as sources
  // in the assistant reply within that most-recent conversation.
  const popularQuestionsResult = await db.execute(sql`
    SELECT
      m.content,
      (ARRAY_AGG(c.id ORDER BY m.created_at DESC))[1] AS conversation_id,
      (ARRAY_AGG(c.title ORDER BY m.created_at DESC))[1] AS conversation_title,
      MAX(m.created_at) AS last_asked_at,
      COUNT(*)::int AS ask_count,
      (
        SELECT COALESCE(
          JSON_AGG(DISTINCT JSONB_BUILD_OBJECT('folderId', f.id, 'name', f.name))
            FILTER (WHERE f.id IS NOT NULL),
          '[]'::json
        )
        FROM ${messagesTable} am
        JOIN ${conversationsTable} ac ON ac.id = am.conversation_id AND ac.mentor_id = ${mentorId}
        CROSS JOIN LATERAL JSONB_ARRAY_ELEMENTS(am.sources) AS src
        JOIN document_folder_assignments dfa
          ON dfa.document_id = (src->>'documentId')::int
          AND dfa.user_id = ${userId}
        JOIN ${foldersTable} f ON f.id = dfa.folder_id
        WHERE am.role = 'assistant'
          AND am.conversation_id = (ARRAY_AGG(c.id ORDER BY m.created_at DESC))[1]
      ) AS people
    FROM ${messagesTable} m
    JOIN ${conversationsTable} c ON c.id = m.conversation_id AND c.mentor_id = ${mentorId}
    WHERE m.role = 'user'
    ${sinceMessageFilter}
    GROUP BY m.content
    ORDER BY ask_count DESC, last_asked_at DESC
    LIMIT 20
  `);

  // Summary totals
  const convTotalResult = sinceDate
    ? await db.execute(sql`
        SELECT COUNT(*)::int AS total FROM ${conversationsTable}
        WHERE mentor_id = ${mentorId} AND created_at >= ${sinceDate.toISOString()}
      `)
    : await db.execute(sql`
        SELECT COUNT(*)::int AS total FROM ${conversationsTable} WHERE mentor_id = ${mentorId}
      `);

  const docTotalResult = sinceDate
    ? await db.execute(sql`
        SELECT COUNT(*)::int AS total FROM documents
        WHERE mentor_id = ${mentorId} AND created_at >= ${sinceDate.toISOString()}
      `)
    : await db.execute(sql`
        SELECT COUNT(*)::int AS total FROM documents WHERE mentor_id = ${mentorId}
      `);

  type PersonRow = { folder_id: number; name: string; doc_count: number; ready_count: number; conv_count: number };
  type PersonBadge = { folderId: number; name: string };
  type QuestionRow = { content: string; conversation_id: number; conversation_title: string; last_asked_at: string; ask_count: number; people: PersonBadge[] | null };
  type TotalRow = { total: number };

  const topPeopleRows = topPeopleResult.rows as PersonRow[];
  const popularQuestionsRows = popularQuestionsResult.rows as QuestionRow[];
  const convTotal = (convTotalResult.rows as TotalRow[])[0]?.total ?? 0;
  const docTotal = (docTotalResult.rows as TotalRow[])[0]?.total ?? 0;

  res.json({
    topPeople: topPeopleRows.map(r => ({
      folderId: r.folder_id,
      name: r.name,
      docCount: r.doc_count,
      readyCount: r.ready_count,
      convCount: r.conv_count,
    })),
    recentQuestions: popularQuestionsRows.map(r => ({
      content: r.content,
      conversationId: r.conversation_id,
      conversationTitle: r.conversation_title,
      createdAt: r.last_asked_at,
      askCount: r.ask_count,
      people: r.people ?? [],
    })),
    totalConversations: convTotal,
    totalDocuments: docTotal,
  });
});

export default router;
