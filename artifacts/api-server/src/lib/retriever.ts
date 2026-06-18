import { db, documentChunksTable, documentsTable } from "@workspace/db";
import { eq, sql, and, isNotNull } from "drizzle-orm";
import { logger } from "./logger";

export interface RetrievedChunk {
  documentId: number;
  documentTitle: string;
  excerpt: string;
  rank: number;
}

// Reciprocal Rank Fusion constant (60 is the standard default).
const RRF_K = 60;

async function getEmbeddingClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
  const { default: OpenAI } = await import("openai");
  return new OpenAI({ apiKey });
}

async function getQueryEmbedding(query: string): Promise<number[] | null> {
  try {
    const client = await getEmbeddingClient();
    const response = await client.embeddings.create({
      model: "text-embedding-3-small",
      input: query,
    });
    return response.data[0]?.embedding ?? null;
  } catch (err) {
    logger.warn({ err }, "Query embedding failed — falling back to FTS only");
    return null;
  }
}

export async function retrieveRelevantChunks(
  mentorId: number,
  query: string,
  topK = 5
): Promise<RetrievedChunk[]> {
  // ── 1. Full-text search ────────────────────────────────────────────────────
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .join(" & ");

  let ftsResults: { id: number; documentId: number; documentTitle: string; excerpt: string }[] = [];

  if (words) {
    try {
      const rows = await db
        .select({
          id: documentChunksTable.id,
          documentId: documentChunksTable.documentId,
          documentTitle: documentsTable.title,
          excerpt: documentChunksTable.content,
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
        .orderBy(
          sql`ts_rank(to_tsvector('english', ${documentChunksTable.content}), to_tsquery('english', ${words})) DESC`
        )
        .limit(topK * 2);
      ftsResults = rows;
    } catch {
      // tsquery parse failure — skip FTS
    }
  }

  // ── 2. Vector similarity search ────────────────────────────────────────────
  let vectorResults: { id: number; documentId: number; documentTitle: string; excerpt: string }[] = [];

  const queryEmbedding = await getQueryEmbedding(query);
  if (queryEmbedding) {
    try {
      const embeddingLiteral = `[${queryEmbedding.join(",")}]`;
      const rows = await db
        .select({
          id: documentChunksTable.id,
          documentId: documentChunksTable.documentId,
          documentTitle: documentsTable.title,
          excerpt: documentChunksTable.content,
        })
        .from(documentChunksTable)
        .innerJoin(documentsTable, eq(documentChunksTable.documentId, documentsTable.id))
        .where(
          and(
            eq(documentChunksTable.mentorId, mentorId),
            eq(documentsTable.status, "ready"),
            isNotNull(documentChunksTable.embedding)
          )
        )
        .orderBy(sql`${documentChunksTable.embedding} <=> ${embeddingLiteral}::vector`)
        .limit(topK * 2);
      vectorResults = rows;
    } catch (err) {
      logger.warn({ err }, "Vector search failed — using FTS results only");
    }
  }

  // ── 3. Reciprocal Rank Fusion ──────────────────────────────────────────────
  // If only one source has results, use it directly.
  const hasFts = ftsResults.length > 0;
  const hasVec = vectorResults.length > 0;

  if (!hasFts && !hasVec) {
    // ── 4. ILIKE fallback (last resort) ───────────────────────────────────────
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

  // Build RRF score map keyed by chunk id.
  const scores = new Map<
    number,
    { documentId: number; documentTitle: string; excerpt: string; score: number }
  >();

  const addRanks = (
    rows: { id: number; documentId: number; documentTitle: string; excerpt: string }[],
    weight: number
  ) => {
    rows.forEach((row, rank) => {
      const existing = scores.get(row.id);
      const contribution = weight / (RRF_K + rank + 1);
      if (existing) {
        existing.score += contribution;
      } else {
        scores.set(row.id, {
          documentId: row.documentId,
          documentTitle: row.documentTitle,
          excerpt: row.excerpt,
          score: contribution,
        });
      }
    });
  };

  // Equal weight when both sources fire; full weight when only one does.
  addRanks(ftsResults, 1.0);
  addRanks(vectorResults, 1.0);

  const merged = Array.from(scores.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return merged.map((r) => ({
    documentId: r.documentId,
    documentTitle: r.documentTitle,
    excerpt: r.excerpt,
    rank: r.score,
  }));
}
