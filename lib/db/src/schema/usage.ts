import { pgTable, text, integer, serial, timestamp } from "drizzle-orm/pg-core";
import { uniqueIndex } from "drizzle-orm/pg-core";

export const usageTable = pgTable(
  "usage",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    month: text("month").notNull(),
    questionCount: integer("question_count").notNull().default(0),
    documentCount: integer("document_count").notNull().default(0),
    tokenCountIn: integer("token_count_in").notNull().default(0),
    tokenCountOut: integer("token_count_out").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("usage_user_month_idx").on(t.userId, t.month)]
);

export type Usage = typeof usageTable.$inferSelect;
