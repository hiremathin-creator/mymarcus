import { pgTable, text, serial, integer, uniqueIndex } from "drizzle-orm/pg-core";
import { documentsTable } from "./documents";

export const documentFolderAssignmentsTable = pgTable(
  "document_folder_assignments",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documentsTable.id, { onDelete: "cascade" }),
    folderId: integer("folder_id"),
    category: text("category"),
  },
  (t) => [uniqueIndex("dfa_user_doc_idx").on(t.userId, t.documentId)],
);

export type DocumentFolderAssignment = typeof documentFolderAssignmentsTable.$inferSelect;
