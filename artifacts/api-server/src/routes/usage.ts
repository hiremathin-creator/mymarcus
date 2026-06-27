import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, usageTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

type AuthedRequest = { userId: string };

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

router.get("/usage", requireAuth, async (req, res): Promise<void> => {
  const { userId } = req as typeof req & AuthedRequest;
  const month = currentMonth();

  const [row] = await db
    .select()
    .from(usageTable)
    .where(and(eq(usageTable.userId, userId), eq(usageTable.month, month)));

  res.json({
    month,
    questionCount: row?.questionCount ?? 0,
    documentCount: row?.documentCount ?? 0,
    tokenCountIn: row?.tokenCountIn ?? 0,
    tokenCountOut: row?.tokenCountOut ?? 0,
  });
});

export default router;
