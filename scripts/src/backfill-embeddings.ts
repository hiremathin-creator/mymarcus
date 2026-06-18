import { db, documentChunksTable } from "@workspace/db";
import { isNull, eq } from "drizzle-orm";
import OpenAI from "openai";

if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set");
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const BATCH_SIZE = 100;

async function main() {
  const chunks = await db
    .select({ id: documentChunksTable.id, content: documentChunksTable.content })
    .from(documentChunksTable)
    .where(isNull(documentChunksTable.embedding));

  if (chunks.length === 0) {
    console.log("No chunks need embedding — all done.");
    return;
  }

  console.log(`Embedding ${chunks.length} chunks in batches of ${BATCH_SIZE}…`);

  let done = 0;
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const response = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: batch.map((c) => c.content),
    });

    for (let j = 0; j < batch.length; j++) {
      const embedding = response.data[j]?.embedding;
      if (!embedding) continue;
      await db
        .update(documentChunksTable)
        .set({ embedding })
        .where(eq(documentChunksTable.id, batch[j].id));
    }

    done += batch.length;
    console.log(`  ${done} / ${chunks.length}`);
  }

  console.log("Done.");
}

main().catch((err) => { console.error(err); process.exit(1); });
