/**
 * One-time backfill: migrate legacy audio recordings to sourceType="audio".
 *
 * Before the audio ingest route was added, voice memo recordings were stored
 * with sourceType="text". This script finds those documents using two
 * heuristics and flips them to sourceType="audio" + isAudioRecording=true so
 * they render as AudioDocCard and the re-process button becomes available.
 *
 * Heuristics (OR-joined):
 *   1. sourceType="text", sourceUrl IS NULL, title LIKE 'Recording %'
 *      → auto-generated title from the original audio ingest route
 *   2. sourceType="text", sourceUrl IS NULL, isAudioRecording=true
 *      → explicitly flagged by the old route but sourceType was never updated
 *
 * Safe to re-run: already-migrated rows (sourceType="audio") are skipped.
 *
 * Usage:
 *   pnpm --filter @workspace/scripts run backfill-audio-source-type
 */

import { db, documentsTable } from "@workspace/db";
import { eq, and, isNull, or, like } from "drizzle-orm";

async function main() {
  console.log("Scanning for legacy audio recordings…");

  const candidates = await db
    .select({
      id: documentsTable.id,
      title: documentsTable.title,
      sourceType: documentsTable.sourceType,
      isAudioRecording: documentsTable.isAudioRecording,
    })
    .from(documentsTable)
    .where(
      and(
        eq(documentsTable.sourceType, "text"),
        isNull(documentsTable.sourceUrl),
        or(
          like(documentsTable.title, "Recording %"),
          eq(documentsTable.isAudioRecording, true),
        ),
      ),
    );

  if (candidates.length === 0) {
    console.log("No legacy audio recordings found — nothing to migrate.");
    process.exit(0);
  }

  console.log(`Found ${candidates.length} document(s) to migrate:`);
  for (const doc of candidates) {
    console.log(`  [${doc.id}] "${doc.title}" (isAudioRecording=${doc.isAudioRecording})`);
  }

  const ids = candidates.map((d) => d.id);

  let updated = 0;
  for (const id of ids) {
    await db
      .update(documentsTable)
      .set({ sourceType: "audio", isAudioRecording: true })
      .where(eq(documentsTable.id, id));
    updated++;
  }

  console.log(`\nMigration complete. Updated ${updated} document(s) to sourceType="audio".`);
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
