import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, mentorsTable } from "@workspace/db";
import { clerkClient } from "@clerk/express";
import { requireAuth } from "../middlewares/requireAuth";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.get("/me/workspace", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as typeof req & { userId: string }).userId;

  const [existing] = await db
    .select()
    .from(mentorsTable)
    .where(eq(mentorsTable.userId, userId));

  if (existing) {
    res.json({ mentorId: existing.id });
    return;
  }

  const [mentor] = await db
    .insert(mentorsTable)
    .values({
      userId,
      name: "My Knowledge Base",
      description: "Personal knowledge base",
    })
    .returning();

  res.status(201).json({ mentorId: mentor.id });
});

router.delete("/me", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as typeof req & { userId: string }).userId;

  try {
    await db.delete(mentorsTable).where(eq(mentorsTable.userId, userId));
    await clerkClient.users.deleteUser(userId);
    res.sendStatus(204);
  } catch (err) {
    logger.error({ err, userId }, "Failed to delete account");
    res.status(500).json({ error: "Failed to delete account" });
  }
});

export default router;
