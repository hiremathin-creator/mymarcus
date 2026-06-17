import { pgTable, text, serial, timestamp, integer, boolean, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { mentorsTable } from "./mentors";

export const documentsTable = pgTable("documents", {
  id: serial("id").primaryKey(),
  mentorId: integer("mentor_id").notNull().references(() => mentorsTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  sourceType: text("source_type").notNull().$type<"text" | "url" | "youtube" | "twitter" | "audio">(),
  sourceUrl: text("source_url"),
  status: text("status").notNull().default("processing").$type<"processing" | "ready" | "failed">(),
  chunkCount: integer("chunk_count").notNull().default(0),
  errorMessage: text("error_message"),
  isAudioRecording: boolean("is_audio_recording").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  // INVARIANT: is_audio_recording=true requires source_type='audio'.
  // The audio ingest route (/ingest/audio) is the only path that should set
  // isAudioRecording=true, and it must always pair that flag with sourceType="audio".
  // This constraint makes the pairing unbreakable at the DB level — any insert or
  // update that sets is_audio_recording=true without source_type='audio' will fail.
  check("audio_recording_type_invariant", sql`${table.isAudioRecording} = false OR ${table.sourceType} = 'audio'`),
]);

export const insertDocumentSchema = createInsertSchema(documentsTable).omit({ id: true, createdAt: true });
export type InsertDocument = z.infer<typeof insertDocumentSchema>;
export type Document = typeof documentsTable.$inferSelect;
