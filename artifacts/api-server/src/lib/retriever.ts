import { db, documentChunksTable, documentsTable } from "@workspace/db";
import { eq, sql, and } from "drizzle-orm";

export interface RetrievedChunk {
  documentId: number;
  documentTitle: string;
  excerpt: string;
  rank: number;
}

export async function retrieveRelevantChunks(
  mentorId: number,
  query: string,
  topK = 5
): Promise<RetrievedChunk[]> {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .join(" & ");

  if (!words) return [];

  try {
    const results = await db
      .select({
        documentId: documentChunksTable.documentId,
        documentTitle: documentsTable.title,
        excerpt: documentChunksTable.content,
        rank: sql<number>`ts_rank(to_tsvector('english', ${documentChunksTable.content}), to_tsquery('english', ${words}))`,
      })
      .from(documentChunksTable)
      .innerJoin(documentsTable, eq(documentChunksTable.documentId, documentsTable.id))
      .where(
        and(
          eq(documentChunksTable.mentorId, mentorId),
          eq(documentsTable.status, "ready"),
          sql`to_tsvector('english', ${documentChunksTable.content}) @@ to_tsquery('english', ${words})`
        )
      )
      .orderBy(sql`rank DESC`)
      .limit(topK);

    if (results.length > 0) return results;
  } catch {
    // fall through to fallback
  }

  // Fallback: keyword ILIKE search when tsquery fails (e.g., single-word queries)
  const queryWords = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2);

  if (queryWords.length === 0) return [];

  const likePattern = `%${queryWords[0]}%`;

  const fallback = await db
    .select({
      documentId: documentChunksTable.documentId,
      documentTitle: documentsTable.title,
      excerpt: documentChunksTable.content,
      rank: sql<number>`1.0`,
    })
    .from(documentChunksTable)
    .innerJoin(documentsTable, eq(documentChunksTable.documentId, documentsTable.id))
    .where(
      and(
        eq(documentChunksTable.mentorId, mentorId),
        eq(documentsTable.status, "ready"),
        sql`lower(${documentChunksTable.content}) like ${likePattern}`
      )
    )
    .limit(topK);

  return fallback;
}
