import { useState } from "react";
import { useGetAnalytics } from "@workspace/api-client-react";
import { Link } from "wouter";
import { TrendingUp, MessageSquare, FileText, User, BarChart2, Calendar, Hash } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";
import { formatDistanceToNow, subDays, startOfDay } from "date-fns";
import { cn } from "@/lib/utils";

type Range = "7d" | "30d" | "all";

const RANGES: { label: string; value: Range }[] = [
  { label: "Last 7 days", value: "7d" },
  { label: "Last 30 days", value: "30d" },
  { label: "All time", value: "all" },
];

function sinceFromRange(range: Range): string | undefined {
  if (range === "all") return undefined;
  const days = range === "7d" ? 7 : 30;
  return startOfDay(subDays(new Date(), days - 1)).toISOString();
}

type TopicItem = { term: string; count: number };

function TopicsCloud({ topics }: { topics: TopicItem[] }) {
  const maxCount = topics[0]?.count ?? 1;
  return (
    <div className="p-4 rounded-xl border border-border/30 bg-card/40">
      <div className="flex flex-wrap gap-2">
        {topics.map(({ term, count }) => {
          const weight = count / maxCount;
          const size =
            weight > 0.7 ? "text-base" :
            weight > 0.4 ? "text-sm" :
            "text-xs";
          const opacity =
            weight > 0.7 ? "opacity-100" :
            weight > 0.4 ? "opacity-80" :
            "opacity-60";
          return (
            <span
              key={term}
              title={`${count} mention${count === 1 ? "" : "s"}`}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-sans font-medium",
                "border border-primary/15 bg-primary/8 text-primary/80 transition-colors hover:bg-primary/15",
                size,
                opacity,
              )}
            >
              <Hash className="h-2.5 w-2.5 shrink-0" />
              {term}
              {count > 1 && (
                <span className="text-[10px] font-semibold text-primary/50 ml-0.5">{count}</span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function InsightsView() {
  const [range, setRange] = useState<Range>("all");
  const since = sinceFromRange(range);

  const { data, isLoading } = useGetAnalytics(
    since ? { since } : {},
  );

  const topPeople = data?.topPeople ?? [];
  const recentQuestions = data?.recentQuestions ?? [];
  const topTopics = data?.topTopics ?? [];
  const totalConversations = data?.totalConversations ?? 0;
  const totalDocuments = data?.totalDocuments ?? 0;

  const maxDocs = topPeople[0]?.docCount ?? 1;

  const rangeLabel = RANGES.find(r => r.value === range)?.label ?? "All time";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-4xl mx-auto w-full px-4 pb-12 pt-2"
    >
      {/* Header + date range picker */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <BarChart2 className="h-4 w-4 text-primary/60" />
          <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground">
            Insights
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg border border-border/40 bg-card/40">
          <Calendar className="h-3.5 w-3.5 text-muted-foreground/50 ml-1.5 mr-0.5 shrink-0" />
          {RANGES.map(r => (
            <button
              key={r.value}
              onClick={() => setRange(r.value)}
              className={cn(
                "px-2.5 py-1 rounded-md text-xs font-sans font-medium transition-colors",
                range === r.value
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-border/30"
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <>
          <div className="grid grid-cols-2 gap-4 mb-8">
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
          <Skeleton className="h-4 w-32 mb-4 rounded" />
          <div className="space-y-2">
            {[0, 1, 2].map(i => <Skeleton key={i} className="h-14 rounded-lg" />)}
          </div>
          <Skeleton className="h-4 w-40 mt-8 mb-4 rounded" />
          <div className="space-y-2">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-12 rounded-lg" />)}
          </div>
        </>
      ) : (
        <>
          {/* Summary stat cards */}
          <div className="grid grid-cols-2 gap-4 mb-10">
            <div className="flex flex-col gap-1 p-5 rounded-xl border border-border/40 bg-card/40">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <FileText className="h-4 w-4" />
                <span className="text-xs font-sans uppercase tracking-widest font-semibold">Documents</span>
              </div>
              <p className="font-serif text-3xl text-foreground">{totalDocuments}</p>
              <p className="text-xs font-sans text-muted-foreground">
                {range === "all" ? "total uploaded" : `uploaded · ${rangeLabel.toLowerCase()}`}
              </p>
            </div>
            <div className="flex flex-col gap-1 p-5 rounded-xl border border-border/40 bg-card/40">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <MessageSquare className="h-4 w-4" />
                <span className="text-xs font-sans uppercase tracking-widest font-semibold">Sessions</span>
              </div>
              <p className="font-serif text-3xl text-foreground">{totalConversations}</p>
              <p className="text-xs font-sans text-muted-foreground">
                {range === "all" ? "conversations started" : `started · ${rangeLabel.toLowerCase()}`}
              </p>
            </div>
          </div>

          {/* Top People leaderboard */}
          <div className="mb-10">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp className="h-3.5 w-3.5 text-primary/60" />
              <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground">
                Top People by Content &amp; Conversations
              </p>
            </div>

            {topPeople.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 rounded-xl border border-dashed border-border/60 bg-card/20 text-center">
                <User className="h-8 w-8 text-muted-foreground/30" />
                <p className="font-sans text-sm text-muted-foreground">
                  {range === "all" ? "No people added yet" : `No activity in the ${rangeLabel.toLowerCase()}`}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {topPeople.map((person, idx) => (
                  <div
                    key={person.folderId}
                    className="flex items-center gap-3 px-4 py-3 rounded-xl border border-border/30 bg-card/40"
                  >
                    <span className={cn(
                      "font-serif text-sm shrink-0 w-5 text-center",
                      idx === 0 ? "text-amber-400" : idx === 1 ? "text-zinc-400" : idx === 2 ? "text-amber-600" : "text-muted-foreground/40"
                    )}>
                      {idx + 1}
                    </span>
                    <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <User className="h-3.5 w-3.5 text-primary/60" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <p className="font-sans text-sm text-foreground truncate">{person.name}</p>
                        <div className="flex items-center gap-3 text-xs font-sans text-muted-foreground shrink-0 ml-2">
                          <span title="Documents assigned">
                            {person.docCount} {person.docCount === 1 ? "doc" : "docs"}
                            {person.readyCount < person.docCount && (
                              <span className="text-muted-foreground/50">
                                {" "}· {person.readyCount} ready
                              </span>
                            )}
                          </span>
                          {person.convCount > 0 && (
                            <span className="flex items-center gap-1 text-primary/60" title="Conversations referencing this person's content">
                              <MessageSquare className="h-3 w-3" />
                              {person.convCount}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="h-1 rounded-full bg-border/40 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary/50 transition-all duration-500"
                          style={{ width: `${Math.max(4, Math.round((person.docCount / maxDocs) * 100))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Topics — tag cloud from user message term frequency */}
          {topTopics.length > 0 && (
            <div className="mb-10">
              <div className="flex items-center gap-2 mb-4">
                <Hash className="h-3.5 w-3.5 text-primary/60" />
                <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground">
                  Top Topics
                </p>
              </div>
              <TopicsCloud topics={topTopics} />
            </div>
          )}

          {/* Top Questions — ranked by frequency */}
          <div>
            <div className="flex items-center gap-2 mb-4">
              <MessageSquare className="h-3.5 w-3.5 text-primary/60" />
              <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground">
                Top Questions
              </p>
            </div>

            {recentQuestions.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 rounded-xl border border-dashed border-border/60 bg-card/20 text-center">
                <MessageSquare className="h-8 w-8 text-muted-foreground/30" />
                <p className="font-sans text-sm text-muted-foreground">
                  {range === "all" ? "No questions asked yet" : `No questions in the ${rangeLabel.toLowerCase()}`}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {recentQuestions.map((q, idx) => (
                  <Link
                    key={`${q.conversationId}-${idx}`}
                    href={`/conversations/${q.conversationId}`}
                  >
                    <div className="group flex items-start gap-3 px-4 py-3 rounded-xl border border-border/30 bg-card/40 hover:border-primary/30 hover:bg-card/60 transition-colors cursor-pointer">
                      <MessageSquare className="h-3.5 w-3.5 text-muted-foreground/40 mt-0.5 shrink-0 group-hover:text-primary/50 transition-colors" />
                      <div className="flex-1 min-w-0">
                        <p className="font-sans text-sm text-foreground/90 line-clamp-2 leading-snug">
                          {q.content}
                        </p>
                        <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                          <p className="text-[10px] font-sans text-muted-foreground/50">
                            {formatDistanceToNow(new Date(q.createdAt), { addSuffix: true })}
                          </p>
                          {q.people.length > 0 && (
                            <>
                              <span className="text-[10px] text-muted-foreground/30">·</span>
                              {q.people.map(p => (
                                <Link
                                  key={p.folderId}
                                  href={`/people/${p.folderId}`}
                                  onClick={(e: React.MouseEvent) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-1.5 py-0.5 rounded-full bg-primary/8 text-primary/70 border border-primary/15 hover:bg-primary/15 hover:text-primary transition-colors"
                                >
                                  <User className="h-2.5 w-2.5" />
                                  {p.name}
                                </Link>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                      {q.askCount > 1 && (
                        <span className="shrink-0 text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded-full bg-primary/10 text-primary/70 border border-primary/20">
                          ×{q.askCount}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </motion.div>
  );
}
