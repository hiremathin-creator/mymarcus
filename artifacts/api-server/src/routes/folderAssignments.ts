import { Router, type IRouter } from "express";
import { eq, and, sql } from "drizzle-orm";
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

  await db
    .insert(documentFolderAssignmentsTable)
    .values(
      assignments.map((a) => ({
        userId,
        documentId: a.documentId,
        folderId: a.folderId ?? null,
        category: a.category ?? null,
      })),
    )
    .onConflictDoUpdate({
      target: [documentFolderAssignmentsTable.userId, documentFolderAssignmentsTable.documentId],
      set: {
        folderId: sql`COALESCE(EXCLUDED.folder_id, document_folder_assignments.folder_id)`,
        category: sql`COALESCE(EXCLUDED.category, document_folder_assignments.category)`,
      },
    });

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
