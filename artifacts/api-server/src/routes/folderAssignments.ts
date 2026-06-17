import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, documentFolderAssignmentsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { BulkUpsertFolderAssignmentsBody } from "@workspace/api-zod";

const router: IRouter = Router();

type AuthedRequest = { userId: string };

router.get("/folder-assignments", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const assignments = await db
    .select()
    .from(documentFolderAssignmentsTable)
    .where(eq(documentFolderAssignmentsTable.userId, userId));
  res.json(assignments);
});

router.put("/folder-assignments", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const parsed = BulkUpsertFolderAssignmentsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { assignments } = parsed.data;
  if (assignments.length === 0) {
    const all = await db
      .select()
      .from(documentFolderAssignmentsTable)
      .where(eq(documentFolderAssignmentsTable.userId, userId));
    res.json(all);
    return;
  }

  for (const a of assignments) {
    if (a.folderId != null) {
      // Folder assignment: insert a new row only if this (userId, documentId, folderId) triple doesn't exist yet.
      // This allows the same document to be assigned to multiple folders (people).
      const existing = await db
        .select({ id: documentFolderAssignmentsTable.id })
        .from(documentFolderAssignmentsTable)
        .where(
          and(
            eq(documentFolderAssignmentsTable.userId, userId),
            eq(documentFolderAssignmentsTable.documentId, a.documentId),
            eq(documentFolderAssignmentsTable.folderId, a.folderId),
          ),
        )
        .limit(1);

      if (existing.length === 0) {
        await db.insert(documentFolderAssignmentsTable).values({
          userId,
          documentId: a.documentId,
          folderId: a.folderId,
          category: a.category ?? null,
        });
      }

      // Sync category across all rows for this document so the value stays consistent.
      if (a.category != null) {
        await db
          .update(documentFolderAssignmentsTable)
          .set({ category: a.category })
          .where(
            and(
              eq(documentFolderAssignmentsTable.userId, userId),
              eq(documentFolderAssignmentsTable.documentId, a.documentId),
            ),
          );
      }
    } else if (a.category != null) {
      // Category-only assignment: update every existing row for this document.
      // If no rows exist yet, insert a placeholder row (no folder) to persist the category.
      const updated = await db
        .update(documentFolderAssignmentsTable)
        .set({ category: a.category })
        .where(
          and(
            eq(documentFolderAssignmentsTable.userId, userId),
            eq(documentFolderAssignmentsTable.documentId, a.documentId),
          ),
        )
        .returning({ id: documentFolderAssignmentsTable.id });

      if (updated.length === 0) {
        await db.insert(documentFolderAssignmentsTable).values({
          userId,
          documentId: a.documentId,
          folderId: null,
          category: a.category,
        });
      }
    }
  }

  const all = await db
    .select()
    .from(documentFolderAssignmentsTable)
    .where(eq(documentFolderAssignmentsTable.userId, userId));
  res.json(all);
});

router.delete("/folder-assignments/by-folder/:folderId", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const folderId = Number(req.params.folderId);
  if (isNaN(folderId)) {
    res.status(400).json({ error: "Invalid folderId" });
    return;
  }

  await db
    .delete(documentFolderAssignmentsTable)
    .where(
      and(
        eq(documentFolderAssignmentsTable.userId, userId),
        eq(documentFolderAssignmentsTable.folderId, folderId),
      ),
    );

  res.sendStatus(204);
});

router.delete("/folder-assignments/:documentId", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const documentId = Number(req.params.documentId);
  if (isNaN(documentId)) {
    res.status(400).json({ error: "Invalid documentId" });
    return;
  }

  await db
    .delete(documentFolderAssignmentsTable)
    .where(
      and(
        eq(documentFolderAssignmentsTable.userId, userId),
        eq(documentFolderAssignmentsTable.documentId, documentId),
      ),
    );

  res.sendStatus(204);
});

export default router;
