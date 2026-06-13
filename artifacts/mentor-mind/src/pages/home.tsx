import { useState, useRef, useEffect } from "react";
import { useLocation, useSearch, Link } from "wouter";
import {
  useListDocuments,
  useListConversations,
  useDeleteConversation,
  useDeleteDocument,
  useIngestText,
  useIngestYoutube,
  useIngestTwitter,
  getListDocumentsQueryKey,
  getListConversationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight, FileText, Youtube, Loader2, Trash2,
  MessageSquare, CalendarDays, CheckCircle2, XCircle,
  Clock, Upload, BookOpen, Newspaper, MoreHorizontal,
  User, Globe, ChevronLeft, Users, Mic, Square,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useFolders } from "@/hooks/use-folders";
import { useDocumentFolders } from "@/hooks/use-document-folders";
import { useDocumentCategories } from "@/hooks/use-document-categories";
import { useWorkspace } from "@/hooks/use-workspace";

type Category = "youtube" | "biographies" | "articles" | "others" | "twitter";

function TwitterXIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.74l7.73-8.835L1.254 2.25H8.08l4.259 5.629L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
    </svg>
  );
}

function isYoutubeUrl(raw: string): boolean {
  return /(?:youtube\.com\/watch|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)/i.test(raw);
}

function extractUrls(text: string): string[] {
  return text.split(/[\n,]+/).map(s => s.trim()).filter(s => s.length > 0);
}

type JobStatus = "pending" | "processing" | "done" | "failed";
interface Job { url: string; status: JobStatus; error?: string; }

interface DocItem {
  id: number;
  title: string;
  sourceType: string;
  status: string;
  url?: string | null;
}

const BROWSE_CATEGORIES: {
  id: Category;
  label: string;
  description: string;
  icon: React.ReactNode;
  accent: string;
  border: string;
}[] = [
  {
    id: "youtube",
    label: "YouTube",
    description: "Video transcripts",
    icon: <Youtube className="h-6 w-6" />,
    accent: "text-red-400",
    border: "hover:border-red-500/40 hover:bg-red-500/5",
  },
  {
    id: "biographies",
    label: "Biographies",
    description: "Books & memoirs",
    icon: <BookOpen className="h-6 w-6" />,
    accent: "text-amber-400",
    border: "hover:border-amber-500/40 hover:bg-amber-500/5",
  },
  {
    id: "articles",
    label: "Articles",
    description: "Essays & interviews",
    icon: <Newspaper className="h-6 w-6" />,
    accent: "text-blue-400",
    border: "hover:border-blue-500/40 hover:bg-blue-500/5",
  },
  {
    id: "others",
    label: "Others",
    description: "Record conversations, voice notes & more",
    icon: <MoreHorizontal className="h-6 w-6" />,
    accent: "text-purple-400",
    border: "hover:border-purple-500/40 hover:bg-purple-500/5",
  },
  {
    id: "twitter",
    label: "Twitter / X",
    description: "Tweets & threads",
    icon: <TwitterXIcon className="h-6 w-6" />,
    accent: "text-sky-400",
    border: "hover:border-sky-500/40 hover:bg-sky-500/5",
  },
];

const UPLOAD_CATEGORIES: {
  id: Category;
  label: string;
  description: string;
  icon: React.ReactNode;
  color: string;
}[] = [
  {
    id: "youtube",
    label: "YouTube",
    description: "Paste video links to extract transcripts",
    icon: <Youtube className="h-6 w-6" />,
    color: "hover:border-red-500/40 hover:bg-red-500/5 group-hover:text-red-400",
  },
  {
    id: "biographies",
    label: "Biographies",
    description: "Books, memoirs, life stories",
    icon: <BookOpen className="h-6 w-6" />,
    color: "hover:border-amber-500/40 hover:bg-amber-500/5 group-hover:text-amber-400",
  },
  {
    id: "articles",
    label: "Articles",
    description: "Essays, interviews, blog posts",
    icon: <Newspaper className="h-6 w-6" />,
    color: "hover:border-blue-500/40 hover:bg-blue-500/5 group-hover:text-blue-400",
  },
  {
    id: "others",
    label: "Others",
    description: "Record conversations, notes & anything else",
    icon: <MoreHorizontal className="h-6 w-6" />,
    color: "hover:border-purple-500/40 hover:bg-purple-500/5 group-hover:text-purple-400",
  },
  {
    id: "twitter",
    label: "Twitter / X",
    description: "Import tweets by pasting their URLs",
    icon: <TwitterXIcon className="h-6 w-6" />,
    color: "hover:border-sky-500/40 hover:bg-sky-500/5 group-hover:text-sky-400",
  },
];

function getStatusIcon(status: string) {
  switch (status) {
    case "processing": return <Loader2 className="h-3 w-3 animate-spin text-amber-500 shrink-0" />;
    case "ready": return <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />;
    case "failed": return <XCircle className="h-3 w-3 text-destructive shrink-0" />;
    default: return null;
  }
}

function getCategoryIcon(cat: Category) {
  const meta = BROWSE_CATEGORIES.find(c => c.id === cat);
  return meta ? meta.icon : <FileText className="h-3.5 w-3.5" />;
}

function getCategoryAccent(cat: Category) {
  return BROWSE_CATEGORIES.find(c => c.id === cat)?.accent ?? "text-muted-foreground";
}

// --- PEOPLE HUB (all persons grid) ---
function PeopleHubView({
  folders,
  allDocs,
  docFolderMap,
  onFolderClick,
  onAddContent,
  onAddPerson,
}: {
  folders: { id: string; name: string }[];
  allDocs: DocItem[];
  docFolderMap: Record<number, string>;
  onFolderClick: (id: string) => void;
  onAddContent: () => void;
  onAddPerson: (name: string) => void;
}) {
  const [hubPersonName, setHubPersonName] = useState("");
  const getCount = (folderId: string) =>
    Object.values(docFolderMap).filter(fid => fid === folderId).length;

  if (folders.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="max-w-4xl mx-auto w-full px-4 pb-12"
      >
        <div className="flex flex-col items-center text-center gap-5 py-16 px-8 rounded-2xl border border-dashed border-border/60 bg-card/20">
          <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
            <Users className="h-6 w-6 text-primary/50" />
          </div>
          <div className="space-y-1.5 max-w-xs">
            <p className="font-serif text-lg text-foreground">No people yet</p>
            <p className="font-sans text-sm text-muted-foreground">
              Add a person to start building their knowledge profile.
            </p>
          </div>
          <form
            className="flex w-full max-w-xs gap-2"
            onSubmit={e => {
              e.preventDefault();
              const name = hubPersonName.trim();
              if (!name) return;
              onAddPerson(name);
              setHubPersonName("");
            }}
          >
            <input
              autoFocus
              value={hubPersonName}
              onChange={e => setHubPersonName(e.target.value)}
              placeholder="Name…"
              className="flex-1 min-w-0 bg-background border border-border rounded-lg px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60 placeholder:text-muted-foreground/50"
            />
            <Button type="submit" size="sm" disabled={!hubPersonName.trim()} className="shrink-0">
              Add
            </Button>
          </form>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-4xl mx-auto w-full px-4 pb-12"
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-primary/60" />
          <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground">
            People
          </p>
        </div>
        <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5" onClick={onAddContent}>
          <Upload className="h-3.5 w-3.5" />
          Add content
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {folders.map(folder => {
          const count = getCount(folder.id);
          return (
            <motion.button
              key={folder.id}
              onClick={() => onFolderClick(folder.id)}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="flex flex-col items-start gap-3 p-4 rounded-xl border border-border/40 bg-card/40 text-left hover:border-primary/40 hover:bg-card/60 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                  <User className="h-4 w-4 text-primary/60" />
                </div>
                {count > 0 && (
                  <span className="text-xs font-sans text-muted-foreground">{count}</span>
                )}
              </div>
              <div>
                <p className="font-serif text-sm font-medium text-foreground">{folder.name}</p>
                <p className="text-[10px] font-sans text-muted-foreground/50 mt-0.5">
                  {count > 0 ? `${count} item${count !== 1 ? "s" : ""}` : "No content yet"}
                </p>
              </div>
            </motion.button>
          );
        })}
      </div>

      {allDocs.length > 0 && (
        <div className="mt-10">
          <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-4">
            All uploaded content
          </p>
          <div className="space-y-1.5">
            {allDocs.map(doc => (
              <div key={doc.id} className="flex items-center gap-3 px-3 py-2.5 bg-card/40 border border-border/30 rounded-lg">
                <span className="text-muted-foreground/60 shrink-0">
                  {doc.sourceType === "youtube" ? <Youtube className="h-3.5 w-3.5" /> :
                   doc.sourceType === "url" ? <Globe className="h-3.5 w-3.5" /> :
                   doc.sourceType === "twitter" ? <TwitterXIcon className="h-3.5 w-3.5" /> :
                   <FileText className="h-3.5 w-3.5" />}
                </span>
                <span className="flex-1 min-w-0 text-sm font-sans text-foreground/90 truncate">{doc.title}</span>
                {getStatusIcon(doc.status)}
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

// --- PERSON CATEGORY VIEW (4 cards for a specific person) ---
function PersonCategoryView({
  folderName,
  folderDocs,
  categoryMap,
  onCategoryClick,
  onBack,
  onAddContent,
}: {
  folderName: string;
  folderDocs: DocItem[];
  categoryMap: Record<number, string>;
  onCategoryClick: (cat: Category) => void;
  onBack: () => void;
  onAddContent: (cat: Category) => void;
}) {
  const countForCat = (cat: Category) =>
    folderDocs.filter(d => categoryMap[d.id] === cat).length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-4xl mx-auto w-full px-4 pb-12"
    >
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-xs font-sans text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          People
        </button>
        <span className="text-muted-foreground/30 text-xs">/</span>
        <div className="flex items-center gap-1.5">
          <User className="h-3.5 w-3.5 text-primary/60" />
          <span className="text-sm font-serif text-foreground">{folderName}</span>
        </div>
      </div>

      {/* 4 category cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {BROWSE_CATEGORIES.map(cat => {
          const count = countForCat(cat.id);
          return (
            <motion.button
              key={cat.id}
              onClick={() => count > 0 ? onCategoryClick(cat.id) : onAddContent(cat.id)}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className={`group flex flex-col items-start gap-3 p-5 rounded-xl border border-border/40 bg-card/40 text-left transition-all cursor-pointer ${cat.border}`}
            >
              <div className={`transition-colors text-muted-foreground ${cat.accent} group-hover:${cat.accent}`}>
                {cat.icon}
              </div>
              <div>
                <p className="font-serif text-sm font-medium text-foreground">{cat.label}</p>
                <p className="font-sans text-xs text-muted-foreground mt-0.5 leading-snug">{cat.description}</p>
                {count > 0 && (
                  <p className="font-sans text-[10px] text-primary/60 mt-1">{count} item{count !== 1 ? "s" : ""}</p>
                )}
              </div>
            </motion.button>
          );
        })}
      </div>

      {folderDocs.length === 0 && (
        <p className="text-sm font-sans text-muted-foreground/50 text-center mt-10">
          No content assigned to {folderName} yet. Upload content and assign it here.
        </p>
      )}
    </motion.div>
  );
}

// --- TWITTER DOC EXPANDED VIEW ---
function TwitterDocExpanded({ doc, onDeleted }: { doc: DocItem; onDeleted: () => void }) {
  const queryClient = useQueryClient();
  const deleteDoc = useDeleteDocument();
  const { mentorId } = useWorkspace();
  const [tweets, setTweets] = useState<{ date: string; text: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (doc.status !== "ready") return;
    setLoading(true);
    fetch(`/api/documents/${doc.id}/chunks`)
      .then(r => r.json())
      .then((data: { chunks: { content: string }[] }) => {
        const allText = data.chunks.map(c => c.content).join(" ");
        const cleaned = allText.replace(/^@\w+ tweets\s*/i, "").trim();
        const parsed: { date: string; text: string }[] = [];
        const regex = /\[(\d{4}-\d{2}-\d{2})\]\s+((?:(?!\[\d{4}-\d{2}-\d{2}\]).)+)/g;
        for (const m of cleaned.matchAll(regex)) {
          const text = m[2].trim();
          if (text.length > 0) parsed.push({ date: m[1], text });
        }
        if (parsed.length === 0 && cleaned.length > 0) {
          for (const line of cleaned.split(/\n+/)) {
            const t = line.trim();
            if (t.length > 5) parsed.push({ date: "", text: t });
          }
        }
        setTweets(parsed);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [doc.id, doc.status]);

  const handleDelete = () => {
    deleteDoc.mutate({ id: doc.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
        onDeleted();
      },
    });
  };

  return (
    <div className="rounded-xl border border-border/30 bg-card/30 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border/20">
        <TwitterXIcon className="h-4 w-4 text-sky-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-sans text-foreground/90 truncate">{doc.title}</p>
          {doc.status === "ready" && tweets.length > 0 && (
            <p className="text-[11px] font-sans text-muted-foreground">{tweets.length} tweet{tweets.length !== 1 ? "s" : ""}</p>
          )}
          {doc.status === "processing" && (
            <p className="text-[11px] font-sans text-amber-500">Indexing…</p>
          )}
          {doc.status === "failed" && (
            <p className="text-[11px] font-sans text-destructive">Failed to index</p>
          )}
        </div>
        {confirmDelete ? (
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-sans text-muted-foreground">Delete?</span>
            <button
              onClick={handleDelete}
              disabled={deleteDoc.isPending}
              className="text-[11px] font-sans text-destructive hover:underline disabled:opacity-50"
            >
              Yes
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="text-[11px] font-sans text-muted-foreground hover:underline"
            >
              No
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmDelete(true)}
            className="shrink-0 p-1.5 rounded-md text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Tweet feed */}
      {doc.status === "ready" && (
        <div className="divide-y divide-border/20">
          {loading ? (
            [0, 1, 2].map(i => (
              <div key={i} className="flex gap-3 px-4 py-3 animate-pulse">
                <div className="shrink-0 mt-0.5 w-6 h-6 rounded-full bg-muted/30" />
                <div className="flex-1 space-y-1.5 pt-0.5">
                  <div className="h-2 bg-muted/30 rounded w-1/4" />
                  <div className="h-2 bg-muted/30 rounded w-full" />
                  <div className="h-2 bg-muted/30 rounded w-3/4" />
                </div>
              </div>
            ))
          ) : tweets.length > 0 ? (
            tweets.map((t, i) => (
              <div key={i} className="flex gap-3 px-4 py-3 hover:bg-card/40 transition-colors">
                <div className="shrink-0 mt-0.5 w-6 h-6 rounded-full bg-sky-900/50 flex items-center justify-center">
                  <TwitterXIcon className="h-3 w-3 text-sky-400" />
                </div>
                <div className="min-w-0 flex-1">
                  {t.date && (
                    <p className="text-[10px] font-sans text-muted-foreground mb-0.5">{t.date}</p>
                  )}
                  <p className="text-xs font-sans text-foreground/85 leading-relaxed break-words">{t.text}</p>
                </div>
              </div>
            ))
          ) : (
            <p className="px-4 py-3 text-xs font-sans text-muted-foreground">No tweets found.</p>
          )}
        </div>
      )}

      {doc.status === "failed" && (
        <p className="px-4 py-3 text-xs font-sans text-muted-foreground">
          Indexing failed. Delete and try again.
        </p>
      )}
    </div>
  );
}

// --- CATEGORY CONTENT VIEW (docs for person + category) ---
function CategoryContentView({
  folderName,
  folderId,
  category,
  folderDocs,
  categoryMap,
  onBack,
  onAddContent,
}: {
  folderName: string;
  folderId: string;
  category: Category;
  folderDocs: DocItem[];
  categoryMap: Record<number, string>;
  onBack: () => void;
  onAddContent: (cat: Category) => void;
}) {
  const [, setLocation] = useLocation();
  const catMeta = BROWSE_CATEGORIES.find(c => c.id === category)!;
  const docs = folderDocs.filter(d => categoryMap[d.id] === category);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-4xl mx-auto w-full px-4 pb-12"
    >
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6">
        <button
          onClick={() => setLocation("/?view=people")}
          className="text-xs font-sans text-muted-foreground hover:text-foreground transition-colors"
        >
          People
        </button>
        <span className="text-muted-foreground/30 text-xs">/</span>
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-sans text-muted-foreground hover:text-foreground transition-colors"
        >
          <User className="h-3 w-3" />
          {folderName}
        </button>
        <span className="text-muted-foreground/30 text-xs">/</span>
        <div className={`flex items-center gap-1.5 text-xs font-sans ${catMeta.accent}`}>
          <span className="h-3 w-3">{getCategoryIcon(category)}</span>
          {catMeta.label}
        </div>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div className={`flex items-center gap-2 ${catMeta.accent}`}>
          {catMeta.icon}
          <h2 className="font-serif text-xl text-foreground">{catMeta.label}</h2>
          {docs.length > 0 && (
            <span className="text-sm font-sans text-muted-foreground ml-1">
              ({docs.length})
            </span>
          )}
        </div>
        <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5" onClick={() => onAddContent(category)}>
          <Upload className="h-3.5 w-3.5" />
          Add {catMeta.label}
        </Button>
      </div>

      {docs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
          <span className={`opacity-30 ${catMeta.accent}`}>{catMeta.icon}</span>
          <p className="font-sans text-sm text-muted-foreground">
            No {catMeta.label.toLowerCase()} content for {folderName} yet.
          </p>
          <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5 mt-2" onClick={() => onAddContent(category)}>
            <Upload className="h-3.5 w-3.5" />
            Add {catMeta.label}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {docs.map(doc =>
            category === "twitter" ? (
              <TwitterDocExpanded key={doc.id} doc={doc} onDeleted={() => {}} />
            ) : (
              <div
                key={doc.id}
                className="flex items-center gap-3 px-4 py-3 bg-card/40 border border-border/30 rounded-lg hover:bg-card/60 transition-colors group"
              >
                <span className={`shrink-0 ${catMeta.accent}`}>
                  {catMeta.icon}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-sans text-foreground/90 truncate">{doc.title}</p>
                  {doc.url && (
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={e => e.stopPropagation()}
                      className="text-[11px] font-sans text-muted-foreground/60 hover:text-primary truncate block mt-0.5"
                    >
                      {doc.url}
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {getStatusIcon(doc.status)}
                  {doc.status === "ready" && (
                    <span className="text-[10px] font-sans text-emerald-500">Indexed</span>
                  )}
                  {doc.status === "processing" && (
                    <span className="text-[10px] font-sans text-amber-500">Processing…</span>
                  )}
                  {doc.status === "failed" && (
                    <span className="text-[10px] font-sans text-destructive">Failed</span>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </motion.div>
  );
}

// --- FOLDER PICKER (after upload) ---
function FolderPicker({
  docCount,
  onAssign,
  onSkip,
}: {
  docCount: number;
  onAssign: (folderId: string) => void;
  onSkip: () => void;
}) {
  const { folders } = useFolders();
  return (
    <div className="space-y-6 py-2">
      <div className="text-center space-y-2">
        <div className="flex items-center justify-center">
          <div className="h-12 w-12 rounded-full bg-emerald-500/10 flex items-center justify-center">
            <CheckCircle2 className="h-6 w-6 text-emerald-500" />
          </div>
        </div>
        <p className="font-serif text-lg text-foreground">Added to knowledge base!</p>
        <p className="text-sm font-sans text-muted-foreground">
          {docCount} item{docCount !== 1 ? "s" : ""} queued for indexing.
        </p>
      </div>
      <div className="space-y-3">
        <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground text-center">
          Assign to a person (optional)
        </p>
        <div className="flex flex-wrap gap-2 justify-center">
          {folders.map(f => (
            <button
              key={f.id}
              onClick={() => onAssign(f.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border/50 bg-card/50 hover:bg-accent/60 hover:border-primary/40 transition-all text-xs font-sans text-foreground/80"
            >
              <User className="h-3 w-3 text-primary/60" />
              {f.name}
            </button>
          ))}
        </div>
      </div>
      <div className="flex justify-center">
        <button
          onClick={onSkip}
          className="text-xs text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2"
        >
          Skip — don't assign
        </button>
      </div>
    </div>
  );
}

// --- YOUTUBE UPLOAD ---
function YouTubeUpload({ onDone }: { onDone: (docIds: number[]) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestYoutube = useIngestYoutube();
  const { mentorId } = useWorkspace();
  const [bulkInput, setBulkInput] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [running, setRunning] = useState(false);
  const collectedIds = useRef<number[]>([]);

  const validUrls = extractUrls(bulkInput).filter(isYoutubeUrl);
  const allDone = jobs.length > 0 && !running;
  const doneCount = jobs.filter(j => j.status === "done").length;
  const failedCount = jobs.filter(j => j.status === "failed").length;

  const handleStart = async () => {
    if (!validUrls.length) return;
    const initial: Job[] = validUrls.map(url => ({ url, status: "pending" }));
    setJobs(initial);
    setRunning(true);
    collectedIds.current = [];

    const updateJob = (url: string, patch: Partial<Job>) =>
      setJobs(prev => prev.map(j => j.url === url ? { ...j, ...patch } : j));

    await Promise.all(validUrls.map(async (url) => {
      updateJob(url, { status: "processing" });
      try {
        await new Promise<void>((resolve, reject) => {
          ingestYoutube.mutate(
            { id: mentorId ?? 0, data: { url, title: undefined } },
            {
              onSuccess: (data) => {
                updateJob(url, { status: "done" });
                collectedIds.current.push((data as { id: number }).id);
                resolve();
              },
              onError: (err) => { updateJob(url, { status: "failed", error: String(err) }); reject(err); },
            }
          );
        });
      } catch { /* captured above */ }
    }));

    setRunning(false);
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    if (collectedIds.current.length > 0) {
      toast({ title: "Transcripts queued", description: "YouTube videos are being processed." });
    }
  };

  return (
    <div className="space-y-4">
      <Textarea
        placeholder={"https://youtube.com/watch?v=…\nhttps://youtu.be/…"}
        className="min-h-[160px] font-mono text-sm bg-background/50 border-border/50 resize-none placeholder:font-sans"
        value={bulkInput}
        onChange={e => setBulkInput(e.target.value)}
        disabled={running}
      />
      <p className="text-xs text-muted-foreground">{validUrls.length} valid YouTube link(s) detected</p>
      {jobs.length > 0 && (
        <div className="space-y-1.5 max-h-48 overflow-y-auto">
          {allDone && (
            <p className="text-sm font-medium mb-2">
              {doneCount} of {jobs.length} queued
              {failedCount > 0 && <span className="text-destructive ml-2">({failedCount} failed)</span>}
            </p>
          )}
          {jobs.map(job => (
            <div key={job.url} className="flex items-center gap-2 text-xs rounded-md border border-border/30 bg-background/40 px-3 py-2">
              {job.status === "pending" && <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
              {job.status === "processing" && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />}
              {job.status === "done" && <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />}
              {job.status === "failed" && <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" />}
              <span className="font-mono truncate text-muted-foreground">{job.url}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2">
        {allDone && doneCount > 0 && (
          <Button variant="outline" size="sm" onClick={() => onDone(collectedIds.current)}>
            Next →
          </Button>
        )}
        <Button onClick={handleStart} disabled={running || validUrls.length === 0}>
          {running
            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Processing…</>
            : <><Youtube className="mr-2 h-4 w-4" />Extract Transcripts</>}
        </Button>
      </div>
    </div>
  );
}

// --- TWITTER UPLOAD ---
function TwitterUpload({ onDone }: { onDone: (docIds: number[]) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestTwitter = useIngestTwitter();
  const { mentorId } = useWorkspace();
  const [tab, setTab] = useState<"handle" | "url">("handle");

  // Handle mode state
  const [handle, setHandle] = useState("");
  const [maxTweets, setMaxTweets] = useState(200);

  // URL mode state
  const [urlsText, setUrlsText] = useState("");

  const [phase, setPhase] = useState<"idle" | "submitting" | "polling" | "done" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [docId, setDocId] = useState<number | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const parsedUrls = urlsText
    .split(/[\n,]+/)
    .map(u => u.trim())
    .filter(u => /(?:twitter\.com|x\.com)\/[A-Za-z0-9_]+\/status\/\d+/.test(u));

  const cleanHandle = handle.replace(/^@/, "").trim();
  const isHandleValid = cleanHandle.length > 0 && /^[A-Za-z0-9_]{1,50}$/.test(cleanHandle);

  const stopPolling = () => {
    if (pollRef.current !== null) { clearInterval(pollRef.current); pollRef.current = null; }
  };

  useEffect(() => () => stopPolling(), []);

  const reset = () => {
    stopPolling();
    setPhase("idle");
    setError(null);
    setDocId(null);
  };

  const startPolling = (id: number, successMsg: string) => {
    pollRef.current = setInterval(async () => {
      try {
        const docs = await queryClient.fetchQuery({
          queryKey: getListDocumentsQueryKey(mentorId ?? 0),
          queryFn: () =>
            fetch(`/api/mentors/${mentorId ?? 0}/documents`)
              .then(r => r.json()) as Promise<{ id: number; status: string; chunkCount: number; errorMessage?: string | null }[]>,
          staleTime: 0,
        });
        const doc = docs.find(d => d.id === id);
        if (!doc) return;
        if (doc.status === "ready") {
          stopPolling();
          queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
          toast({ title: "Tweets indexed", description: successMsg });
          setPhase("done");
        } else if (doc.status === "failed") {
          stopPolling();
          setError(doc.errorMessage ?? "Failed to import tweets.");
          setPhase("failed");
          queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
        }
      } catch { /* ignore poll errors */ }
    }, 3000);
  };

  const handleImport = () => {
    if (phase !== "idle") return;
    if (tab === "handle" && !isHandleValid) return;
    if (tab === "url" && parsedUrls.length === 0) return;

    setPhase("submitting");
    setError(null);

    const body: { handle?: string; maxTweets?: number; urls?: string[] } =
      tab === "handle"
        ? { handle: cleanHandle, maxTweets }
        : { urls: parsedUrls };

    const successMsg = tab === "handle"
      ? `@${cleanHandle} tweets are ready.`
      : `${parsedUrls.length} tweet${parsedUrls.length !== 1 ? "s" : ""} are ready.`;

    ingestTwitter.mutate(
      { id: mentorId ?? 0, data: body },
      {
        onSuccess: (data) => {
          const id = (data as { id: number }).id;
          setDocId(id);
          setPhase("polling");
          startPolling(id, successMsg);
        },
        onError: (err) => {
          const apiErr = err as { data?: { error?: string }; message?: string };
          setError(apiErr.data?.error ?? apiErr.message ?? String(err));
          setPhase("failed");
        },
      }
    );
  };

  const isLoading = phase === "submitting" || phase === "polling";
  const isDone = phase === "done";
  const isFailed = phase === "failed";
  const canSubmit = tab === "handle" ? isHandleValid : parsedUrls.length > 0;

  return (
    <div className="space-y-4">
      {/* Tab switcher */}
      <div className="flex rounded-lg bg-background/40 border border-border/40 p-0.5 gap-0.5">
        {(["handle", "url"] as const).map(t => (
          <button
            key={t}
            onClick={() => { if (!isLoading && !isDone) { setTab(t); setError(null); } }}
            className={cn(
              "flex-1 py-1.5 text-xs font-sans rounded-md transition-colors",
              tab === t
                ? "bg-sky-600/80 text-white"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t === "handle" ? "By Handle" : "By URL"}
          </button>
        ))}
      </div>

      {tab === "handle" ? (
        <div className="space-y-3">
          <p className="text-xs font-sans text-muted-foreground">
            Fetch recent tweets from any public account. Requires a Twitter API Basic plan ($100/mo) — you'll see a clear error if credits are depleted.
          </p>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs select-none">@</span>
              <input
                value={handle}
                onChange={e => { setHandle(e.target.value); setError(null); if (isFailed) setPhase("idle"); }}
                placeholder="naval"
                disabled={isLoading || isDone}
                className="w-full bg-background/50 border border-border/50 rounded-md pl-6 pr-3 py-2 text-sm font-mono outline-none focus:ring-1 focus:ring-sky-500/60 disabled:opacity-50"
              />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-xs text-muted-foreground">Max</span>
              <input
                type="number"
                min={1}
                max={1000}
                value={maxTweets}
                onChange={e => setMaxTweets(Math.max(1, Math.min(1000, parseInt(e.target.value) || 200)))}
                disabled={isLoading || isDone}
                className="w-20 bg-background/50 border border-border/50 rounded-md px-2 py-2 text-sm text-center outline-none focus:ring-1 focus:ring-sky-500/60 disabled:opacity-50"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs font-sans text-muted-foreground">
            Paste tweet URLs — one per line. Works with twitter.com and x.com links. Free, no API plan needed.
          </p>
          <textarea
            value={urlsText}
            onChange={e => { setUrlsText(e.target.value); setError(null); if (isFailed) setPhase("idle"); }}
            placeholder={"https://twitter.com/naval/status/1002103360646823936\nhttps://x.com/naval/status/1003353497082535936"}
            disabled={isLoading || isDone}
            rows={5}
            className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-xs font-mono outline-none focus:ring-1 focus:ring-sky-500/60 disabled:opacity-50 resize-none leading-relaxed"
          />
          {parsedUrls.length > 0 && (
            <p className="text-[11px] font-sans text-sky-400/80">
              {parsedUrls.length} valid tweet URL{parsedUrls.length !== 1 ? "s" : ""} detected
            </p>
          )}
        </div>
      )}

      {isFailed && error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
          <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-xs font-sans text-destructive leading-relaxed">{error}</p>
        </div>
      )}

      {isDone && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          <p className="text-xs font-sans text-emerald-500">Tweets imported and indexed. Find them in the person's Twitter folder.</p>
        </div>
      )}

      <div className="flex justify-end gap-2">
        {isDone && docId !== null && (
          <Button variant="outline" size="sm" onClick={() => onDone([docId])}>
            Next →
          </Button>
        )}
        {isFailed && (
          <Button variant="outline" size="sm" onClick={reset}>
            Try again
          </Button>
        )}
        <Button
          onClick={handleImport}
          disabled={isLoading || !canSubmit || isDone}
          className="bg-sky-600 hover:bg-sky-700 text-white"
        >
          {isLoading
            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{phase === "submitting" ? "Queuing…" : "Importing…"}</>
            : <><TwitterXIcon className="mr-2 h-4 w-4" />Import Tweets</>}
        </Button>
      </div>
    </div>
  );
}

// --- OTHERS UPLOAD (record + notes) ---
function OthersUpload({ onDone }: { onDone: (docIds: number[]) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestText = useIngestText();
  const { mentorId } = useWorkspace();

  // Recording state
  const [recPhase, setRecPhase] = useState<"idle" | "recording" | "uploading" | "done" | "failed">("idle");
  const [recTitle, setRecTitle] = useState("");
  const [recSeconds, setRecSeconds] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Notes state
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });

  const formatTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const startRecording = async () => {
    setRecError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4" });
      chunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => stream.getTracks().forEach(t => t.stop());
      mr.start(250);
      mediaRecorderRef.current = mr;
      setRecSeconds(0);
      setRecPhase("recording");
      timerRef.current = setInterval(() => setRecSeconds(s => s + 1), 1000);
    } catch {
      setRecError("Microphone access denied. Please allow microphone access and try again.");
    }
  };

  const stopRecording = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    mediaRecorderRef.current?.stop();
    setRecPhase("uploading");
    setTimeout(() => uploadAudio(), 400); // wait for final chunks
  };

  const uploadAudio = async () => {
    const blob = new Blob(chunksRef.current, { type: chunksRef.current[0]?.type || "audio/webm" });
    if (blob.size < 1000) {
      setRecError("Recording too short — please record at least a few seconds.");
      setRecPhase("idle");
      return;
    }
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const formData = new FormData();
    formData.append("audio", blob, `recording.${ext}`);
    const title = recTitle.trim() || `Recording ${new Date().toLocaleDateString()}`;
    formData.append("title", title);
    try {
      const res = await fetch(`/api/mentors/${mentorId ?? 0}/ingest/audio`, { method: "POST", body: formData });
      if (!res.ok) throw new Error(await res.text());
      const doc = await res.json() as { id: number };
      invalidate();
      toast({ title: "Transcribing…", description: "Your recording is being transcribed and indexed." });
      setRecPhase("done");
      onDone([doc.id]);
    } catch (err) {
      setRecError(String(err));
      setRecPhase("failed");
    }
  };

  const handleNoteSubmit = () => {
    if (!noteTitle.trim() || noteContent.trim().length < 10) return;
    ingestText.mutate(
      { id: mentorId ?? 0, data: { title: noteTitle.trim(), content: noteContent.trim() } },
      {
        onSuccess: (data) => {
          invalidate();
          toast({ title: "Note saved", description: "Your note is being indexed." });
          onDone([(data as { id: number }).id]);
        },
        onError: () => toast({ variant: "destructive", title: "Failed", description: "Could not save the note." }),
      }
    );
  };

  return (
    <Tabs defaultValue="record" className="w-full">
      <TabsList className="grid grid-cols-2 h-9 bg-card border border-border/50 font-sans p-0.5 mb-5">
        <TabsTrigger value="record" className="text-xs data-[state=active]:bg-background h-7">
          <Mic className="mr-1.5 h-3.5 w-3.5" /> Record
        </TabsTrigger>
        <TabsTrigger value="notes" className="text-xs data-[state=active]:bg-background h-7">
          <FileText className="mr-1.5 h-3.5 w-3.5" /> Notes
        </TabsTrigger>
      </TabsList>

      {/* Record tab */}
      <TabsContent value="record" className="mt-0 space-y-4">
        <input
          value={recTitle}
          onChange={e => setRecTitle(e.target.value)}
          placeholder="Conversation title (optional)"
          disabled={recPhase === "recording" || recPhase === "uploading"}
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60 disabled:opacity-50"
        />

        <div className="flex flex-col items-center gap-4 py-6">
          {recPhase === "idle" || recPhase === "failed" ? (
            <button
              onClick={startRecording}
              className="w-20 h-20 rounded-full bg-primary/10 border-2 border-primary/40 flex items-center justify-center hover:bg-primary/20 transition-all hover:scale-105 active:scale-95"
            >
              <Mic className="h-8 w-8 text-primary" />
            </button>
          ) : recPhase === "recording" ? (
            <button
              onClick={stopRecording}
              className="w-20 h-20 rounded-full bg-destructive/10 border-2 border-destructive/50 flex items-center justify-center hover:bg-destructive/20 transition-all relative"
            >
              <span className="absolute inset-0 rounded-full bg-destructive/20 animate-ping" />
              <Square className="h-7 w-7 text-destructive fill-destructive" />
            </button>
          ) : recPhase === "uploading" ? (
            <div className="w-20 h-20 rounded-full bg-muted/30 border-2 border-border/50 flex items-center justify-center">
              <Loader2 className="h-8 w-8 text-muted-foreground animate-spin" />
            </div>
          ) : (
            <div className="w-20 h-20 rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            </div>
          )}

          <div className="text-center space-y-1">
            {recPhase === "idle" && <p className="text-sm font-sans text-muted-foreground">Tap to start recording</p>}
            {recPhase === "recording" && (
              <>
                <p className="font-mono text-2xl text-foreground tabular-nums">{formatTime(recSeconds)}</p>
                <p className="text-xs font-sans text-muted-foreground">Tap the stop button when done</p>
              </>
            )}
            {recPhase === "uploading" && <p className="text-sm font-sans text-muted-foreground">Transcribing…</p>}
            {recPhase === "done" && <p className="text-sm font-sans text-emerald-500">Transcription complete!</p>}
            {recPhase === "failed" && <p className="text-xs font-sans text-muted-foreground">Try again</p>}
          </div>
        </div>

        {recError && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
            <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
            <p className="text-xs font-sans text-destructive leading-relaxed">{recError}</p>
          </div>
        )}

        <p className="text-[10px] font-sans text-muted-foreground text-center leading-relaxed">
          Conversation will be transcribed with speaker detection and indexed into your knowledge base
        </p>
      </TabsContent>

      {/* Notes tab */}
      <TabsContent value="notes" className="mt-0 space-y-4">
        <input
          value={noteTitle}
          onChange={e => setNoteTitle(e.target.value)}
          placeholder="Note title *"
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
        />
        <Textarea
          value={noteContent}
          onChange={e => setNoteContent(e.target.value)}
          placeholder="Paste or type your notes here…"
          className="min-h-[140px] resize-none bg-background/50 border-border/50 text-sm font-sans"
        />
        <div className="flex justify-end">
          <Button
            size="sm"
            className="font-sans text-xs"
            onClick={handleNoteSubmit}
            disabled={!noteTitle.trim() || noteContent.trim().length < 10 || ingestText.isPending}
          >
            {ingestText.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
            Save Note
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
}

// --- CONTENT UPLOAD (text / file) ---
function ContentUpload({
  category,
  onDone,
}: {
  category: Exclude<Category, "youtube" | "twitter">;
  onDone: (docIds: number[]) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestText = useIngestText();
  const { mentorId } = useWorkspace();
  const [textTitle, setTextTitle] = useState("");
  const [textContent, setTextContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });

  const handleTextSubmit = () => {
    if (!textTitle.trim() || textContent.trim().length < 50) return;
    ingestText.mutate(
      { id: mentorId ?? 0, data: { title: textTitle.trim(), content: textContent.trim() } },
      {
        onSuccess: (data) => {
          invalidate();
          toast({ title: "Text queued", description: "Your content is being indexed." });
          onDone([(data as { id: number }).id]);
        },
        onError: () => toast({ variant: "destructive", title: "Failed", description: "Could not process the text." }),
      }
    );
  };

  const handleFileUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (fileTitle.trim()) formData.append("title", fileTitle.trim());
      const res = await fetch(`/api/mentors/${mentorId ?? 0}/ingest/file`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error(await res.text());
      const doc = await res.json() as { id: number };
      invalidate();
      toast({ title: "File queued", description: `${file.name} is being processed.` });
      onDone([doc.id]);
    } catch (err) {
      toast({ variant: "destructive", title: "Upload failed", description: String(err) });
    } finally {
      setUploading(false);
    }
  };

  const label = UPLOAD_CATEGORIES.find(c => c.id === category)?.label ?? category;

  return (
    <Tabs defaultValue="file" className="w-full">
      <TabsList className="grid grid-cols-2 h-9 bg-card border border-border/50 font-sans p-0.5 mb-5">
        <TabsTrigger value="file" className="text-xs data-[state=active]:bg-background h-7">
          <Upload className="mr-1.5 h-3.5 w-3.5" /> Upload File
        </TabsTrigger>
        <TabsTrigger value="text" className="text-xs data-[state=active]:bg-background h-7">
          <FileText className="mr-1.5 h-3.5 w-3.5" /> Paste Text
        </TabsTrigger>
      </TabsList>
      <TabsContent value="file" className="mt-0 space-y-4">
        <div
          onClick={() => fileRef.current?.click()}
          className="border-2 border-dashed border-border/50 hover:border-primary/40 rounded-xl p-8 text-center cursor-pointer transition-colors group"
        >
          <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-3 group-hover:text-primary/60 transition-colors" />
          {file
            ? <p className="text-sm font-medium text-foreground">{file.name}</p>
            : <>
                <p className="text-sm font-medium text-foreground">Click to upload a file</p>
                <p className="text-xs text-muted-foreground mt-1">PDF, TXT, DOCX, MD supported · up to 50 MB</p>
              </>
          }
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,.docx,.doc,.csv"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) { setFile(f); setFileTitle(f.name.replace(/\.[^.]+$/, "")); }
            }}
          />
        </div>
        {file && (
          <input
            value={fileTitle}
            onChange={e => setFileTitle(e.target.value)}
            placeholder="Document title (optional)"
            className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
          />
        )}
        <div className="flex justify-end">
          <Button onClick={handleFileUpload} disabled={!file || uploading}>
            {uploading
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Uploading…</>
              : <><Upload className="mr-2 h-4 w-4" />Upload to {label}</>}
          </Button>
        </div>
      </TabsContent>
      <TabsContent value="text" className="mt-0 space-y-4">
        <input
          value={textTitle}
          onChange={e => setTextTitle(e.target.value)}
          placeholder="Document title (required)"
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
        />
        <Textarea
          value={textContent}
          onChange={e => setTextContent(e.target.value)}
          placeholder="Paste the text content here…"
          className="min-h-[200px] font-mono text-sm bg-background/50 border-border/50 resize-none"
        />
        <p className="text-xs text-muted-foreground">Minimum 50 characters required</p>
        <div className="flex justify-end">
          <Button
            onClick={handleTextSubmit}
            disabled={ingestText.isPending || !textTitle.trim() || textContent.trim().length < 50}
          >
            {ingestText.isPending
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Processing…</>
              : <><FileText className="mr-2 h-4 w-4" />Add to {label}</>}
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
}

// --- ADD PERSON CONTENT MODAL (opens automatically after creating a person) ---
function AddPersonContentModal({
  folderId,
  folderName,
  onClose,
}: {
  folderId: string;
  folderName: string;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<Category>("youtube");
  const { assignToFolder } = useDocumentFolders();
  const { saveCategory } = useDocumentCategories();
  const { toast } = useToast();

  const handleDone = (docIds: number[], category: Category) => {
    if (docIds.length > 0) {
      assignToFolder(docIds, folderId);
      saveCategory(docIds, category);
      toast({
        title: `Added to ${folderName}`,
        description: `${docIds.length} item${docIds.length !== 1 ? "s" : ""} queued for indexing.`,
      });
    }
  };

  const tabs: { id: Category; label: string; icon: React.ReactNode }[] = [
    { id: "youtube", label: "YouTube", icon: <Youtube className="h-3.5 w-3.5" /> },
    { id: "articles", label: "Articles", icon: <Newspaper className="h-3.5 w-3.5" /> },
    { id: "biographies", label: "Books", icon: <BookOpen className="h-3.5 w-3.5" /> },
    { id: "twitter", label: "Twitter", icon: <TwitterXIcon className="h-3.5 w-3.5" /> },
    { id: "others", label: "Others", icon: <MoreHorizontal className="h-3.5 w-3.5" /> },
  ];

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <User className="h-3.5 w-3.5 text-primary/70" />
            </div>
            <div>
              <DialogTitle className="font-serif text-lg leading-tight">
                Add content for {folderName}
              </DialogTitle>
              <DialogDescription className="font-sans text-xs mt-0.5">
                Upload anything — you can always add more later.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={v => setActiveTab(v as Category)} className="mt-1">
          <TabsList className="grid grid-cols-5 h-9 bg-card border border-border/50 font-sans p-0.5 w-full">
            {tabs.map(t => (
              <TabsTrigger
                key={t.id}
                value={t.id}
                className="text-[11px] data-[state=active]:bg-background h-7 gap-1 px-1"
              >
                {t.icon}
                <span className="hidden sm:inline">{t.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="mt-4">
            <TabsContent value="youtube" className="mt-0">
              <YouTubeUpload onDone={ids => handleDone(ids, "youtube")} />
            </TabsContent>
            <TabsContent value="articles" className="mt-0">
              <ContentUpload category="articles" onDone={ids => handleDone(ids, "articles")} />
            </TabsContent>
            <TabsContent value="biographies" className="mt-0">
              <ContentUpload category="biographies" onDone={ids => handleDone(ids, "biographies")} />
            </TabsContent>
            <TabsContent value="twitter" className="mt-0">
              <TwitterUpload onDone={ids => handleDone(ids, "twitter")} />
            </TabsContent>
            <TabsContent value="others" className="mt-0">
              <OthersUpload onDone={ids => handleDone(ids, "others")} />
            </TabsContent>
          </div>
        </Tabs>

        <div className="flex justify-end pt-1">
          <Button variant="outline" size="sm" className="font-sans text-xs" onClick={onClose}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// === MAIN HOME PAGE ===
export default function Home() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [openCategory, setOpenCategory] = useState<Category | null>(null);
  const [pendingDocIds, setPendingDocIds] = useState<number[] | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { mentorId, isLoading: workspaceLoading } = useWorkspace();

  const { folders, addFolder } = useFolders();
  const [firstPersonName, setFirstPersonName] = useState("");
  const [pendingFolderId, setPendingFolderId] = useState<string | null>(null);
  const [newPersonModal, setNewPersonModal] = useState<{ folderId: string; folderName: string } | null>(null);
  const { map: docFolderMap, assignToFolder, getDocIdsForFolder } = useDocumentFolders();
  const { map: categoryMap, saveCategory } = useDocumentCategories();

  // Navigate to a newly-created folder only after it has actually landed in
  // the folders state. addFolder schedules a React state update; calling
  // setLocation in the same tick races against that update, so activeFolder
  // is still undefined on the first re-render and the person view never shows.
  useEffect(() => {
    if (!pendingFolderId) return;
    const found = folders.find(f => f.id === pendingFolderId);
    if (found) {
      setLocation(`/?view=people&folder=${encodeURIComponent(pendingFolderId)}`);
      setNewPersonModal({ folderId: found.id, folderName: found.name });
      setPendingFolderId(null);
    }
  }, [pendingFolderId, folders, setLocation]);

  const params = new URLSearchParams(search);
  const viewParam = params.get("view");
  const activeFolderId = params.get("folder");
  const activeCat = params.get("cat") as Category | null;
  const inPeopleView = viewParam === "people";
  const activeFolder = activeFolderId ? folders.find(f => f.id === activeFolderId) : null;

  const { data: documents, isLoading: docsLoading } = useListDocuments(mentorId ?? 0, {
    query: { queryKey: getListDocumentsQueryKey(mentorId ?? 0), enabled: !!mentorId }
  });

  const { data: conversations, isLoading: convsLoading } = useListConversations(mentorId ?? 0, {
    query: { queryKey: getListConversationsQueryKey(mentorId ?? 0), enabled: !!mentorId }
  });

  const deleteConversation = useDeleteConversation();
  const hasDocuments = documents && documents.length > 0;

  const handleAsk = async () => {
    const q = question.trim();
    if (!q || isCreating || !mentorId) return;
    setIsCreating(true);
    try {
      const res = await fetch(`/api/mentors/${mentorId}/conversations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: q }),
      });
      if (!res.ok) throw new Error("Failed");
      const conv = await res.json() as { id: number };
      setLocation(`/conversations/${conv.id}?q=${encodeURIComponent(q)}`);
    } catch {
      toast({ variant: "destructive", title: "Error", description: "Could not start the session." });
      setIsCreating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleAsk(); }
  };

  const handleDeleteConversation = (id: number) => {
    deleteConversation.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey(mentorId ?? 0) });
        toast({ title: "Session deleted" });
      }
    });
  };

  // Called when upload finishes — save category, then show folder picker
  const handleUploadDone = (docIds: number[]) => {
    if (openCategory && docIds.length > 0) {
      saveCategory(docIds, openCategory);
    }
    setOpenCategory(null);
    if (docIds.length > 0) setPendingDocIds(docIds);
  };

  const handleFolderAssign = (folderId: string) => {
    if (pendingDocIds && pendingDocIds.length > 0) {
      assignToFolder(pendingDocIds, folderId);
      toast({ title: "Assigned", description: `Content added to ${folders.find(f => f.id === folderId)?.name ?? folderId}.` });
    }
    setPendingDocIds(null);
  };

  const closeDialog = () => { setOpenCategory(null); setPendingDocIds(null); };

  const dialogOpen = openCategory !== null || pendingDocIds !== null;
  const activeUploadCat = UPLOAD_CATEGORIES.find(c => c.id === openCategory);

  // Docs assigned to the active folder
  const folderDocIds = activeFolderId ? getDocIdsForFolder(activeFolderId) : new Set<number>();
  const folderDocs = (documents ?? []).filter(d => folderDocIds.has(d.id)) as DocItem[];

  if (workspaceLoading || !mentorId) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100dvh-57px)]">
        <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-[calc(100dvh-57px)]">
      {/* Hero / Prompt */}
      <div className="flex flex-col items-center justify-center px-4 pt-8 md:pt-14 pb-6 md:pb-10">
        <motion.div
          className="w-full max-w-2xl space-y-4 md:space-y-7 text-center"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className="space-y-2">
            <h1 className="text-3xl md:text-5xl font-serif text-foreground tracking-tight">
              {activeFolder
                ? `Ask about ${activeFolder.name}`
                : folders.length === 0
                  ? "Build your Inner Council"
                  : "Ask your Inner Council"}
            </h1>
            <p className="text-muted-foreground font-sans text-sm md:text-base">
              {folders.length === 0
                ? "Add your first person to begin — then upload their content and ask questions."
                : hasDocuments
                  ? "Your curated knowledge group. Go ahead, prompt in!"
                  : "Add content below, then ask questions grounded strictly in that material."}
            </p>
          </div>

          <div className="relative w-full">
            <Textarea
              ref={textareaRef}
              value={question}
              onChange={e => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={hasDocuments ? "What would you like to know?" : "Add content first to ask questions…"}
              disabled={isCreating || !hasDocuments}
              className="pr-14 min-h-[80px] max-h-48 resize-none bg-card border-border shadow-sm text-base font-sans rounded-xl leading-relaxed py-4 pl-5 focus-visible:ring-1 focus-visible:ring-primary/60"
            />
            <Button
              size="icon"
              className="absolute right-3 bottom-3 h-9 w-9 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground shadow"
              onClick={handleAsk}
              disabled={!question.trim() || isCreating || !hasDocuments}
            >
              {isCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            </Button>
          </div>

          <p className="text-[10px] font-sans text-muted-foreground uppercase tracking-widest">
            Answers are grounded strictly in your uploaded content
          </p>
        </motion.div>
      </div>

      {/* Routed content area */}
      <AnimatePresence mode="wait">
        {inPeopleView && activeFolder && activeCat ? (
          // Level 3: specific category content for a person
          <CategoryContentView
            key={`cat-${activeFolderId}-${activeCat}`}
            folderName={activeFolder.name}
            folderId={activeFolderId!}
            category={activeCat}
            folderDocs={folderDocs}
            categoryMap={categoryMap}
            onBack={() => setLocation(`/?view=people&folder=${encodeURIComponent(activeFolderId!)}`)}
            onAddContent={(cat) => setOpenCategory(cat)}
          />
        ) : inPeopleView && activeFolder ? (
          // Level 2: person's 4 category cards
          <PersonCategoryView
            key={`person-${activeFolderId}`}
            folderName={activeFolder.name}
            folderDocs={folderDocs}
            categoryMap={categoryMap}
            onCategoryClick={(cat) =>
              setLocation(`/?view=people&folder=${encodeURIComponent(activeFolderId!)}&cat=${cat}`)
            }
            onBack={() => setLocation("/?view=people")}
            onAddContent={(cat) => setOpenCategory(cat)}
          />
        ) : inPeopleView ? (
          // Level 1: all people cards
          <PeopleHubView
            key="people-hub"
            folders={folders}
            allDocs={(documents ?? []) as DocItem[]}
            docFolderMap={docFolderMap}
            onFolderClick={(id) => setLocation(`/?view=people&folder=${encodeURIComponent(id)}`)}
            onAddContent={() => setOpenCategory("others")}
            onAddPerson={(name) => {
              const id = addFolder(name);
              setPendingFolderId(id);
            }}
          />
        ) : (
          // Default home: onboarding (if empty) or how-it-works + upload boxes + sessions
          <motion.div
            key="home"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="max-w-4xl mx-auto w-full px-4 pb-12"
          >
            {/* Empty-state onboarding when user has no people yet */}
            {folders.length === 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="mb-10"
              >
                <div className="flex flex-col items-center text-center gap-5 p-8 rounded-2xl border border-primary/20 bg-primary/5">
                  <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center">
                    <Users className="h-7 w-7 text-primary/60" />
                  </div>
                  <div className="space-y-2 max-w-sm">
                    <p className="font-serif text-xl text-foreground">Start by adding your first person</p>
                    <p className="font-sans text-sm text-muted-foreground leading-relaxed">
                      MyMarcus is organised around people — a mentor, founder, or thinker you want to learn from.
                      Add them here, then upload their interviews, books, or tweets.
                    </p>
                  </div>
                  <form
                    className="flex w-full max-w-sm gap-2"
                    onSubmit={e => {
                      e.preventDefault();
                      const name = firstPersonName.trim();
                      if (!name) return;
                      const id = addFolder(name);
                      setFirstPersonName("");
                      setPendingFolderId(id);
                    }}
                  >
                    <input
                      autoFocus
                      value={firstPersonName}
                      onChange={e => setFirstPersonName(e.target.value)}
                      placeholder="e.g. Paul Graham, my dad, myself…"
                      className="flex-1 min-w-0 bg-background border border-border rounded-lg px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60 placeholder:text-muted-foreground/50"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!firstPersonName.trim()}
                      className="gap-1.5 shrink-0"
                    >
                      Add
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </form>
                </div>
              </motion.div>
            )}

            {/* How it works */}
            <div className="mb-10">
              <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-5">
                How it works
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    step: "01",
                    icon: (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-6 w-6">
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
                        <path d="M19 8h2M21 8l-2 2M21 8l-2-2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ),
                    title: "Add People",
                    desc: "Create a folder for each person — a mentor, a thinker, a founder, or yourself. Your Inner Council starts here.",
                  },
                  {
                    step: "02",
                    icon: (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-6 w-6">
                        <path d="M12 3v12M8 11l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M4 17v1a2 2 0 002 2h12a2 2 0 002-2v-1" strokeLinecap="round" />
                      </svg>
                    ),
                    title: "Upload Their Content",
                    desc: "Add YouTube videos, articles, tweets, or paste raw text into each person's folder to build their knowledge profile.",
                  },
                  {
                    step: "03",
                    icon: (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-6 w-6">
                        <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M8 10h8M8 14h5" strokeLinecap="round" />
                      </svg>
                    ),
                    title: "Ask Anything",
                    desc: "Type a question and get answers grounded strictly in what you've uploaded — no filler, no hallucination.",
                  },
                ].map(({ step, icon, title, desc }) => (
                  <div
                    key={step}
                    className="relative flex flex-col gap-3 p-5 rounded-xl border border-border/30 bg-card/30"
                  >
                    <div className="flex items-start justify-between">
                      <div className="p-2 rounded-lg bg-background/60 text-muted-foreground border border-border/30">
                        {icon}
                      </div>
                      <span className="font-serif text-3xl text-muted-foreground/20 leading-none select-none">
                        {step}
                      </span>
                    </div>
                    <div>
                      <p className="font-serif text-sm font-medium text-foreground mb-1">{title}</p>
                      <p className="font-sans text-xs text-muted-foreground leading-relaxed">{desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {folders.length > 0 && (
              <>
                <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-4">
                  Add to knowledge base
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {UPLOAD_CATEGORIES.map(cat => (
                    <motion.button
                      key={cat.id}
                      onClick={() => setOpenCategory(cat.id)}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className={`group flex flex-col items-start gap-3 p-5 rounded-xl border border-border/40 bg-card/40 text-left transition-all cursor-pointer ${cat.color}`}
                    >
                      <div className="text-muted-foreground group-hover:scale-105 transition-transform">
                        {cat.icon}
                      </div>
                      <div>
                        <p className="font-serif text-sm font-medium text-foreground">{cat.label}</p>
                        <p className="font-sans text-xs text-muted-foreground mt-0.5 leading-snug">{cat.description}</p>
                      </div>
                    </motion.button>
                  ))}
                </div>
              </>
            )}

            {folders.length > 0 && (convsLoading || (conversations && conversations.length > 0)) && (
              <div className="mt-10">
                <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-4">
                  Recent sessions
                </p>
                {convsLoading ? (
                  <div className="space-y-2">
                    {[1, 2].map(i => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {conversations!.slice().reverse().map(conv => (
                      <div key={conv.id} className="group relative flex items-center">
                        <Link href={`/conversations/${conv.id}`} className="flex-1">
                          <div className="flex items-center p-4 bg-card/60 border border-border/40 rounded-lg hover:bg-card/80 hover:border-primary/30 transition-all cursor-pointer pr-12">
                            <div className="min-w-0 flex-1">
                              <p className="font-serif text-sm text-foreground truncate">{conv.title}</p>
                              <div className="flex items-center gap-3 mt-1 text-[11px] font-sans text-muted-foreground">
                                <span className="flex items-center gap-1">
                                  <CalendarDays className="h-3 w-3" />
                                  {format(new Date(conv.createdAt), "MMM d, yyyy")}
                                </span>
                                <span className="flex items-center gap-1">
                                  <MessageSquare className="h-3 w-3" />
                                  {conv.messageCount} messages
                                </span>
                              </div>
                            </div>
                          </div>
                        </Link>
                        <div className="absolute right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle className="font-serif">Delete session?</AlertDialogTitle>
                                <AlertDialogDescription className="font-sans">This session will be permanently removed.</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter className="font-sans">
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDeleteConversation(conv.id)}
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                >
                                  Delete
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Upload / Folder Picker Dialog */}
      <Dialog open={dialogOpen} onOpenChange={open => { if (!open) closeDialog(); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            {pendingDocIds !== null ? (
              <>
                <DialogTitle className="font-serif text-xl">Assign to folder</DialogTitle>
                <DialogDescription className="font-sans text-sm">
                  Choose which person this content belongs to.
                </DialogDescription>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3 mb-1">
                  {activeUploadCat && <span className="text-muted-foreground">{activeUploadCat.icon}</span>}
                  <DialogTitle className="font-serif text-xl">
                    Add to {activeUploadCat?.label}
                  </DialogTitle>
                </div>
                <DialogDescription className="font-sans text-sm">
                  {activeUploadCat?.description}
                </DialogDescription>
              </>
            )}
          </DialogHeader>

          <AnimatePresence mode="wait">
            {pendingDocIds !== null ? (
              <motion.div key="folder-picker" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <FolderPicker
                  docCount={pendingDocIds.length}
                  onAssign={handleFolderAssign}
                  onSkip={() => setPendingDocIds(null)}
                />
              </motion.div>
            ) : openCategory === "youtube" ? (
              <motion.div key="youtube" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <YouTubeUpload onDone={handleUploadDone} />
              </motion.div>
            ) : openCategory === "twitter" ? (
              <motion.div key="twitter" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <TwitterUpload onDone={handleUploadDone} />
              </motion.div>
            ) : openCategory === "others" ? (
              <motion.div key="others" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <OthersUpload onDone={handleUploadDone} />
              </motion.div>
            ) : openCategory !== null ? (
              <motion.div key={openCategory} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <ContentUpload category={openCategory} onDone={handleUploadDone} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </DialogContent>
      </Dialog>

      {newPersonModal && (
        <AddPersonContentModal
          folderId={newPersonModal.folderId}
          folderName={newPersonModal.folderName}
          onClose={() => setNewPersonModal(null)}
        />
      )}
    </div>
  );
}
