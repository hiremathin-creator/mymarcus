import { useState, useMemo } from "react";
import { useGetAdminMonths, useGetAdminStats, useGetAdminUsers } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChevronUp, ChevronDown, ChevronsUpDown, ShieldAlert } from "lucide-react";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";

type SortKey = "email" | "joinedAt" | "questionCount" | "documentCountAllTime" | "tokenCountIn" | "tokenCountOut" | "estimatedCostCents";
type SortDir = "asc" | "desc";

function SortIcon({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (col !== sortKey) return <ChevronsUpDown className="h-3 w-3 opacity-30 ml-1 inline" />;
  return sortDir === "desc"
    ? <ChevronDown className="h-3 w-3 opacity-70 ml-1 inline" />
    : <ChevronUp className="h-3 w-3 opacity-70 ml-1 inline" />;
}

function KpiCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <Card className="bg-card/50 border-border/40">
      <CardHeader className="pb-1 pt-4 px-4">
        <CardTitle className="text-[11px] font-sans font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent className="pb-4 px-4">
        <div className="text-2xl font-serif font-medium text-foreground">{value}</div>
        {sub && <p className="text-[11px] font-sans text-muted-foreground/60 mt-0.5">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function KpiCardSkeleton() {
  return (
    <Card className="bg-card/50 border-border/40">
      <CardHeader className="pb-1 pt-4 px-4">
        <Skeleton className="h-3 w-28 rounded" />
      </CardHeader>
      <CardContent className="pb-4 px-4">
        <Skeleton className="h-7 w-16 rounded mt-1" />
      </CardContent>
    </Card>
  );
}

export default function AdminPage() {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [month, setMonth] = useState<string>(currentMonth);
  const [sortKey, setSortKey] = useState<SortKey>("estimatedCostCents");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const { data: months } = useGetAdminMonths();
  const { data: stats, isLoading: statsLoading, isError: statsError, error: statsRawError } = useGetAdminStats(
    { month }
  );
  const { data: users, isLoading: usersLoading } = useGetAdminUsers(
    { month }
  );

  const is403 = statsError && (statsRawError as { status?: number })?.status === 403;

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(d => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const sortedUsers = useMemo(() => {
    if (!users) return [];
    return [...users].sort((a, b) => {
      const av = a[sortKey] ?? 0;
      const bv = b[sortKey] ?? 0;
      if (typeof av === "string" && typeof bv === "string") {
        return sortDir === "desc" ? bv.localeCompare(av) : av.localeCompare(bv);
      }
      return sortDir === "desc" ? Number(bv) - Number(av) : Number(av) - Number(bv);
    });
  }, [users, sortKey, sortDir]);

  const colHead = (key: SortKey, label: string) => (
    <TableHead
      className="cursor-pointer select-none whitespace-nowrap text-[11px] font-sans"
      onClick={() => handleSort(key)}
    >
      {label}
      <SortIcon col={key} sortKey={sortKey} sortDir={sortDir} />
    </TableHead>
  );

  if (is403) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[100dvh] bg-background gap-3 text-center px-4">
        <ShieldAlert className="h-10 w-10 text-muted-foreground/40" />
        <p className="font-serif text-xl text-foreground">Not authorized</p>
        <p className="font-sans text-sm text-muted-foreground max-w-sm">
          This page is only accessible to the product owner. Make sure{" "}
          <code className="text-xs bg-muted/40 px-1 py-0.5 rounded">ADMIN_USER_ID</code> is set to your Clerk user ID.
        </p>
      </div>
    );
  }

  const availableMonths = months && months.length > 0
    ? months
    : [currentMonth];

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border/40 bg-background/95 sticky top-0 z-10 px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-primary-foreground text-xs font-bold font-serif">
            M
          </div>
          <span className="font-serif text-base tracking-wide">MyMarcus</span>
          <span className="text-muted-foreground/40 font-sans text-sm">/ Admin</span>
        </div>

        <Select value={month} onValueChange={setMonth}>
          <SelectTrigger className="w-36 h-8 text-xs font-sans">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {availableMonths.map(m => (
              <SelectItem key={m} value={m} className="text-xs font-sans">
                {format(parseISO(`${m}-01`), "MMMM yyyy")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </header>

      <main className="px-6 py-6 max-w-7xl mx-auto space-y-6">

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {statsLoading ? (
            [0, 1, 2, 3].map(i => <KpiCardSkeleton key={i} />)
          ) : stats ? (
            <>
              <KpiCard label="Total users" value={stats.totalUsers} />
              <KpiCard
                label="Active this month"
                value={stats.activeUsersThisMonth}
                sub={`${stats.totalUsers > 0 ? Math.round((stats.activeUsersThisMonth / stats.totalUsers) * 100) : 0}% of total`}
              />
              <KpiCard
                label="Questions asked"
                value={stats.totalQuestionsThisMonth.toLocaleString()}
                sub="this month"
              />
              <KpiCard
                label="Est. COGS"
                value={`$${(stats.estimatedCostCents / 100).toFixed(2)}`}
                sub={`~$${(stats.estimatedCostCents / 100 * 0.7).toFixed(2)}–$${(stats.estimatedCostCents / 100 * 1.3).toFixed(2)} range`}
              />
            </>
          ) : null}
        </div>

        {/* User Table */}
        <Card className="bg-card/30 border-border/40">
          <CardHeader className="pb-2 pt-4 px-5">
            <CardTitle className="font-sans text-sm font-semibold text-foreground">
              Users — {format(parseISO(`${month}-01`), "MMMM yyyy")}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {usersLoading ? (
              <div className="px-5 pb-5 space-y-3">
                {[0, 1, 2, 3].map(i => (
                  <div key={i} className="flex gap-4">
                    <Skeleton className="h-4 w-48 rounded" />
                    <Skeleton className="h-4 w-20 rounded" />
                    <Skeleton className="h-4 w-12 rounded" />
                    <Skeleton className="h-4 w-12 rounded" />
                    <Skeleton className="h-4 w-16 rounded" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border/30 hover:bg-transparent">
                      <TableHead className="cursor-pointer select-none text-[11px] font-sans pl-5" onClick={() => handleSort("email")}>
                        Email<SortIcon col="email" sortKey={sortKey} sortDir={sortDir} />
                      </TableHead>
                      {colHead("joinedAt", "Joined")}
                      {colHead("questionCount", "Questions")}
                      {colHead("documentCountAllTime", "Docs (all time)")}
                      {colHead("tokenCountIn", "Tokens in")}
                      {colHead("tokenCountOut", "Tokens out")}
                      {colHead("estimatedCostCents", "Est. cost")}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedUsers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center text-muted-foreground/50 text-sm font-sans py-8">
                          No users yet
                        </TableCell>
                      </TableRow>
                    ) : (
                      sortedUsers.map(row => (
                        <TableRow key={row.userId} className="border-border/20 hover:bg-muted/10">
                          <TableCell className="font-sans text-sm pl-5 max-w-[200px] truncate">
                            {row.email ?? (
                              <span className="text-muted-foreground/40 italic text-xs">unknown</span>
                            )}
                          </TableCell>
                          <TableCell className="font-sans text-xs text-muted-foreground whitespace-nowrap">
                            {row.joinedAt
                              ? format(parseISO(row.joinedAt), "MMM d, yyyy")
                              : "—"}
                          </TableCell>
                          <TableCell className={cn("font-sans text-sm text-right tabular-nums", row.questionCount > 0 ? "text-foreground" : "text-muted-foreground/40")}>
                            {row.questionCount.toLocaleString()}
                          </TableCell>
                          <TableCell className="font-sans text-sm text-right tabular-nums text-muted-foreground">
                            {row.documentCountAllTime.toLocaleString()}
                          </TableCell>
                          <TableCell className="font-sans text-xs text-right tabular-nums text-muted-foreground">
                            {row.tokenCountIn.toLocaleString()}
                          </TableCell>
                          <TableCell className="font-sans text-xs text-right tabular-nums text-muted-foreground">
                            {row.tokenCountOut.toLocaleString()}
                          </TableCell>
                          <TableCell className="font-sans text-sm text-right tabular-nums pr-5">
                            ${(row.estimatedCostCents / 100).toFixed(2)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Payments placeholder */}
        <Card className="bg-card/20 border-border/30 border-dashed">
          <CardHeader className="pb-2 pt-4 px-5">
            <CardTitle className="font-sans text-sm font-semibold text-muted-foreground/60">
              Payments
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5">
            <p className="font-sans text-sm text-muted-foreground/40">
              Subscription and payment data will appear here once Stripe is integrated.
              Each user row will show their plan tier, billing status, MRR contribution, and churn date if applicable.
            </p>
          </CardContent>
        </Card>

      </main>
    </div>
  );
}
