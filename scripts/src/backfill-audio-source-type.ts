/**
 * One-time backfill: migrate legacy audio recordings to sourceType="audio"
 * and ensure the isAudioRecording flag is set on all audio docs.
 *
 * Pass 1 — legacy text docs
 * Before the audio ingest route was added, voice memo recordings were stored
 * with sourceType="text". This pass finds those documents using two heuristics
 * and flips them to sourceType="audio" + isAudioRecording=true.
 *
 * Heuristics (OR-joined):
 *   1. sourceType="text", sourceUrl IS NULL, title LIKE 'Recording %'
 *      → auto-generated title from the original audio ingest route
 *   2. sourceType="text", sourceUrl IS NULL, isAudioRecording=true
 *      → explicitly flagged by the old route but sourceType was never updated
 *
 * Pass 2 — sourceType="audio" docs with isAudioRecording=false
 * After MIME-type detection was added (Task #50), new uploads correctly set
 * both fields. However, documents uploaded before that change may have
 * sourceType="audio" but isAudioRecording=false if they were saved by an
 * older version of the route that only set sourceType.
 *
 * Safe to re-run: already-correct rows are skipped by each WHERE clause.
 *
 * Usage:
 *   pnpm --filter @workspace/scripts run backfill-audio-source-type
 */

import { db, documentsTable } from "@workspace/db";
import { eq, and, isNull, or, like } from "drizzle-orm";

async function main() {
  // ── Pass 1: legacy text docs ──────────────────────────────────────────────
  console.log("Pass 1: scanning for legacy sourceType='text' audio recordings…");

  const textCandidates = await db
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

  if (textCandidates.length === 0) {
    console.log("  No legacy text audio recordings found.");
  } else {
    console.log(`  Found ${textCandidates.length} document(s) to migrate:`);
    for (const doc of textCandidates) {
      console.log(`    [${doc.id}] "${doc.title}" (isAudioRecording=${doc.isAudioRecording})`);
    }
    for (const doc of textCandidates) {
      await db
        .update(documentsTable)
        .set({ sourceType: "audio", isAudioRecording: true })
        .where(eq(documentsTable.id, doc.id));
    }
    console.log(`  Migrated ${textCandidates.length} document(s) to sourceType="audio".`);
  }

  // ── Pass 2: sourceType="audio" with isAudioRecording=false ───────────────
  console.log("Pass 2: scanning for sourceType='audio' docs with isAudioRecording=false…");

  const audioFlagCandidates = await db
    .select({
      id: documentsTable.id,
      title: documentsTable.title,
      isAudioRecording: documentsTable.isAudioRecording,
    })
    .from(documentsTable)
    .where(
      and(
        eq(documentsTable.sourceType, "audio"),
        or(
          eq(documentsTable.isAudioRecording, false),
          isNull(documentsTable.isAudioRecording),
        ),
      ),
    );

  if (audioFlagCandidates.length === 0) {
    console.log("  No sourceType='audio' docs with missing flag found.");
  } else {
    console.log(`  Found ${audioFlagCandidates.length} document(s) to fix:`);
    for (const doc of audioFlagCandidates) {
      console.log(`    [${doc.id}] "${doc.title}" (isAudioRecording=${doc.isAudioRecording})`);
    }
    for (const doc of audioFlagCandidates) {
      await db
        .update(documentsTable)
        .set({ isAudioRecording: true })
        .where(eq(documentsTable.id, doc.id));
    }
    console.log(`  Fixed ${audioFlagCandidates.length} document(s).`);
  }

  const total = textCandidates.length + audioFlagCandidates.length;
  console.log(`\nBackfill complete. ${total} document(s) updated in total.`);
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
