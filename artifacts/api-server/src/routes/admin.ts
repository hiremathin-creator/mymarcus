import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { eq, sql, count } from "drizzle-orm";
import { db, usageTable, mentorsTable, documentsTable } from "@workspace/db";
import { clerkClient } from "@clerk/express";
import { requireAuth } from "../middlewares/requireAuth";
import { logger } from "../lib/logger";

const router: IRouter = Router();

type AuthedRequest = { userId: string };

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const adminUserId = process.env.ADMIN_USER_ID;
  if (!adminUserId) {
    res.status(403).json({ error: "Admin access not configured — set ADMIN_USER_ID secret" });
    return;
  }
  const { userId } = req as typeof req & AuthedRequest;
  if (userId !== adminUserId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  next();
}

router.get("/admin/months", requireAuth, requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db
    .selectDistinct({ month: usageTable.month })
    .from(usageTable)
    .orderBy(sql`${usageTable.month} DESC`);
  res.json(rows.map(r => r.month));
});

router.get("/admin/stats", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const month =
    typeof req.query.month === "string"
      ? req.query.month
      : new Date().toISOString().slice(0, 7);

  const [totalUsersResult] = await db
    .select({ total: sql<number>`COUNT(DISTINCT ${mentorsTable.userId})` })
    .from(mentorsTable);

  const [usageAgg] = await db
    .select({
      activeUsers: sql<number>`COUNT(CASE WHEN ${usageTable.questionCount} > 0 THEN 1 END)`,
      totalQuestions: sql<number>`COALESCE(SUM(${usageTable.questionCount}), 0)`,
      totalDocuments: sql<number>`COALESCE(SUM(${usageTable.documentCount}), 0)`,
      totalTokensIn: sql<number>`COALESCE(SUM(${usageTable.tokenCountIn}), 0)`,
      totalTokensOut: sql<number>`COALESCE(SUM(${usageTable.tokenCountOut}), 0)`,
    })
    .from(usageTable)
    .where(eq(usageTable.month, month));

  const tokensIn = Number(usageAgg?.totalTokensIn ?? 0);
  const tokensOut = Number(usageAgg?.totalTokensOut ?? 0);
  // Rates: $0.000000002/token in, $0.000000008/token out (GPT-4o-mini)
  // estimatedCostCents = dollars * 100
  const estimatedCostCents = Math.round(
    (tokensIn * 0.000000002 + tokensOut * 0.000000008) * 100
  );

  res.json({
    month,
    totalUsers: Number(totalUsersResult?.total ?? 0),
    activeUsersThisMonth: Number(usageAgg?.activeUsers ?? 0),
    totalQuestionsThisMonth: Number(usageAgg?.totalQuestions ?? 0),
    totalDocumentsThisMonth: Number(usageAgg?.totalDocuments ?? 0),
    estimatedCostCents,
  });
});

router.get("/admin/users", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const month =
    typeof req.query.month === "string"
      ? req.query.month
      : new Date().toISOString().slice(0, 7);

  const allMentors = await db
    .selectDistinct({ userId: mentorsTable.userId })
    .from(mentorsTable);

  const allUserIds = allMentors.map(m => m.userId).filter(Boolean);

  if (allUserIds.length === 0) {
    res.json([]);
    return;
  }

  const [usageRows, docCounts] = await Promise.all([
    db.select().from(usageTable).where(eq(usageTable.month, month)),
    db
      .select({
        userId: mentorsTable.userId,
        documentCount: count(documentsTable.id),
      })
      .from(mentorsTable)
      .leftJoin(documentsTable, eq(documentsTable.mentorId, mentorsTable.id))
      .groupBy(mentorsTable.userId),
  ]);

  const usageByUser = new Map(usageRows.map(r => [r.userId, r]));
  const docCountByUser = new Map(docCounts.map(r => [r.userId, Number(r.documentCount)]));

  let clerkByUser = new Map<string, { email: string | null; createdAt: number }>();
  try {
    const clerkResult = await clerkClient.users.getUserList({
      userId: allUserIds,
      limit: 500,
    });
    for (const u of clerkResult.data) {
      clerkByUser.set(u.id, {
        email:
          u.emailAddresses.find(e => e.id === u.primaryEmailAddressId)?.emailAddress ?? null,
        createdAt: u.createdAt,
      });
    }
  } catch (err) {
    logger.warn({ err }, "Failed to fetch Clerk user list for admin dashboard");
  }

  const rows = allUserIds.map(userId => {
    const usage = usageByUser.get(userId);
    const clerk = clerkByUser.get(userId);
    const tokensIn = usage?.tokenCountIn ?? 0;
    const tokensOut = usage?.tokenCountOut ?? 0;
    // Rates: $0.000000002/token in, $0.000000008/token out (GPT-4o-mini)
    const estimatedCostCents = Math.round(
      (tokensIn * 0.000000002 + tokensOut * 0.000000008) * 100
    );

    return {
      userId,
      email: clerk?.email ?? null,
      joinedAt: clerk ? new Date(clerk.createdAt).toISOString() : null,
      questionCount: usage?.questionCount ?? 0,
      documentCountAllTime: docCountByUser.get(userId) ?? 0,
      tokenCountIn: tokensIn,
      tokenCountOut: tokensOut,
      estimatedCostCents,
    };
  });

  res.json(rows.sort((a, b) => b.questionCount - a.questionCount));
});

export default router;
