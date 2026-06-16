import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, foldersTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import {
  CreateFolderBody,
  RenameFolderBody,
  RenameFolderParams,
  DeleteFolderParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

type AuthedRequest = { userId: string };

router.get("/folders", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const folders = await db
    .select()
    .from(foldersTable)
    .where(eq(foldersTable.userId, userId))
    .orderBy(foldersTable.createdAt);
  res.json(folders);
});

router.post("/folders", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const parsed = CreateFolderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [folder] = await db
    .insert(foldersTable)
    .values({ userId, name: parsed.data.name.trim() })
    .returning();

  res.status(201).json(folder);
});

router.patch("/folders/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = RenameFolderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = RenameFolderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [folder] = await db
    .update(foldersTable)
    .set({ name: parsed.data.name.trim() })
    .where(and(eq(foldersTable.id, params.data.id), eq(foldersTable.userId, userId)))
    .returning();

  if (!folder) {
    res.status(404).json({ error: "Folder not found" });
    return;
  }

  res.json(folder);
});

router.delete("/folders/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;
  const params = DeleteFolderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [folder] = await db
    .delete(foldersTable)
    .where(and(eq(foldersTable.id, params.data.id), eq(foldersTable.userId, userId)))
    .returning();

  if (!folder) {
    res.status(404).json({ error: "Folder not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
