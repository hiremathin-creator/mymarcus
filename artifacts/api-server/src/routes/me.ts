import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, mentorsTable } from "@workspace/db";
import { clerkClient } from "@clerk/express";
import { requireAuth } from "../middlewares/requireAuth";
import { logger } from "../lib/logger";
import { sendWelcomeEmail, sendAccountDeletedEmail } from "../lib/email";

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

  // Fire-and-forget welcome email — does not block the response
  clerkClient.users.getUser(userId)
    .then(user => {
      const email = user.emailAddresses.find(
        e => e.id === user.primaryEmailAddressId
      )?.emailAddress;
      const name = user.firstName ?? user.username ?? null;
      if (email) sendWelcomeEmail(email, name);
    })
    .catch(err => logger.warn({ err, userId }, "Could not fetch user for welcome email"));

  res.status(201).json({ mentorId: mentor.id });
});

router.delete("/me", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as typeof req & { userId: string }).userId;

  try {
    // Fetch email before deletion — Clerk user won't exist afterwards
    let userEmail: string | null = null;
    try {
      const user = await clerkClient.users.getUser(userId);
      userEmail = user.emailAddresses.find(
        e => e.id === user.primaryEmailAddressId
      )?.emailAddress ?? null;
    } catch (err) {
      logger.warn({ err, userId }, "Could not fetch user email before deletion");
    }

    await db.delete(mentorsTable).where(eq(mentorsTable.userId, userId));

    // Send confirmation email before removing the Clerk user
    if (userEmail) await sendAccountDeletedEmail(userEmail);

    await clerkClient.users.deleteUser(userId);
    res.sendStatus(204);
  } catch (err) {
    logger.error({ err, userId }, "Failed to delete account");
    res.status(500).json({ error: "Failed to delete account" });
  }
});

export default router;
