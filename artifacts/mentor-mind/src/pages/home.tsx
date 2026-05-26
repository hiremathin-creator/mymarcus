import { useState, useRef } from "react";
import { useLocation, useSearch, Link } from "wouter";
import {
  useListDocuments,
  useListConversations,
  useDeleteConversation,
  useIngestText,
  useIngestYoutube,
  getListDocumentsQueryKey,
  getListConversationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight, FileText, Youtube, Loader2, Trash2,
  MessageSquare, CalendarDays, CheckCircle2, XCircle,
  Clock, Upload, BookOpen, Newspaper, MoreHorizontal,
  User, Globe, ChevronLeft, Users,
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
import { useFolders } from "@/hooks/use-folders";
import { useDocumentFolders } from "@/hooks/use-document-folders";

const WORKSPACE_MENTOR_ID = 1;

type Category = "youtube" | "biographies" | "articles" | "others";

function isYoutubeUrl(raw: string): boolean {
  return /(?:youtube\.com\/watch|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)/i.test(raw);
}

function extractUrls(text: string): string[] {
  return text.split(/[\n,]+/).map(s => s.trim()).filter(s => s.length > 0);
}

type JobStatus = "pending" | "processing" | "done" | "failed";
interface Job { url: string; status: JobStatus; error?: string; }

const CATEGORIES: { id: Category; label: string; description: string; icon: React.ReactNode; color: string }[] = [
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
    description: "Podcasts, notes, anything else",
    icon: <MoreHorizontal className="h-6 w-6" />,
    color: "hover:border-purple-500/40 hover:bg-purple-500/5 group-hover:text-purple-400",
  },
];

interface DocItem {
  id: number;
  title: string;
  sourceType: string;
  status: string;
  url?: string | null;
}

function getSourceGroup(sourceType: string): "youtube" | "urls" | "documents" {
  if (sourceType === "youtube") return "youtube";
  if (sourceType === "url") return "urls";
  return "documents";
}

function getStatusIcon(status: string) {
  switch (status) {
    case "processing": return <Loader2 className="h-3 w-3 animate-spin text-amber-500 shrink-0" />;
    case "ready": return <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />;
    case "failed": return <XCircle className="h-3 w-3 text-destructive shrink-0" />;
    default: return null;
  }
}

const GROUP_META = {
  youtube: { label: "YouTube", icon: <Youtube className="h-3.5 w-3.5" />, color: "text-red-400" },
  urls:    { label: "Articles & URLs", icon: <Globe className="h-3.5 w-3.5" />, color: "text-blue-400" },
  documents: { label: "Documents", icon: <FileText className="h-3.5 w-3.5" />, color: "text-amber-400" },
} as const;

function ContentGroups({ docs }: { docs: DocItem[] }) {
  const groups = (["youtube", "urls", "documents"] as const)
    .map(key => ({ key, ...GROUP_META[key], docs: docs.filter(d => getSourceGroup(d.sourceType) === key) }))
    .filter(g => g.docs.length > 0);

  if (docs.length === 0) return null;

  return (
    <div className="space-y-6">
      {groups.map(group => (
        <div key={group.key}>
          <div className="flex items-center gap-2 mb-2">
            <span className={group.color}>{group.icon}</span>
            <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground">
              {group.label}
            </p>
            <span className="text-xs text-muted-foreground/50">({group.docs.length})</span>
          </div>
          <div className="space-y-1.5">
            {group.docs.map(doc => (
              <div
                key={doc.id}
                className="flex items-center gap-3 px-3 py-2.5 bg-card/40 border border-border/30 rounded-lg"
              >
                <span className={`shrink-0 ${group.color}`}>{group.icon}</span>
                <span className="flex-1 min-w-0 text-sm font-sans text-foreground/90 truncate">
                  {doc.title}
                </span>
                {getStatusIcon(doc.status)}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PeopleHubView({
  folders,
  allDocs,
  docFolderMap,
  onFolderClick,
  onAddContent,
}: {
  folders: { id: string; name: string }[];
  allDocs: DocItem[];
  docFolderMap: Record<number, string>;
  onFolderClick: (id: string) => void;
  onAddContent: () => void;
}) {
  const getCount = (folderId: string) =>
    Object.values(docFolderMap).filter(fid => fid === folderId).length;

  const getTypeCounts = (folderId: string) => {
    const ids = new Set(
      Object.entries(docFolderMap).filter(([, fid]) => fid === folderId).map(([id]) => Number(id))
    );
    const docs = allDocs.filter(d => ids.has(d.id));
    return {
      youtube: docs.filter(d => d.sourceType === "youtube").length,
      urls: docs.filter(d => d.sourceType === "url").length,
      documents: docs.filter(d => d.sourceType === "text").length,
    };
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-4xl mx-auto w-full px-4 pb-12"
    >
      {/* People folders grid */}
      <div className="mb-10">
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
            const types = getTypeCounts(folder.id);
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
                  {count > 0 ? (
                    <div className="flex items-center gap-2 mt-1">
                      {types.youtube > 0 && (
                        <span className="flex items-center gap-0.5 text-[10px] text-red-400">
                          <Youtube className="h-2.5 w-2.5" />{types.youtube}
                        </span>
                      )}
                      {types.urls > 0 && (
                        <span className="flex items-center gap-0.5 text-[10px] text-blue-400">
                          <Globe className="h-2.5 w-2.5" />{types.urls}
                        </span>
                      )}
                      {types.documents > 0 && (
                        <span className="flex items-center gap-0.5 text-[10px] text-amber-400">
                          <FileText className="h-2.5 w-2.5" />{types.documents}
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-[10px] font-sans text-muted-foreground/50 mt-0.5">No content yet</p>
                  )}
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* All uploaded content */}
      {allDocs.length > 0 && (
        <div>
          <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-4">
            All uploaded content
          </p>
          <ContentGroups docs={allDocs} />
        </div>
      )}
    </motion.div>
  );
}

function FolderView({
  folderId,
  folderName,
  documents,
  folderDocIds,
  onBack,
  onAddContent,
}: {
  folderId: string;
  folderName: string;
  documents: DocItem[];
  folderDocIds: Set<number>;
  onBack: () => void;
  onAddContent: () => void;
}) {
  const folderDocs = documents.filter(d => folderDocIds.has(d.id));

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-4xl mx-auto w-full px-4 pb-12"
    >
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1 text-xs font-sans text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            People
          </button>
          <div className="h-4 w-px bg-border/40" />
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-primary/60" />
            <h2 className="font-serif text-xl text-foreground">{folderName}</h2>
          </div>
          {folderDocs.length > 0 && (
            <span className="text-xs font-sans text-muted-foreground">
              {folderDocs.length} item{folderDocs.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>
        <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5" onClick={onAddContent}>
          <Upload className="h-3.5 w-3.5" />
          Add content
        </Button>
      </div>

      {folderDocs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
          <User className="h-10 w-10 text-muted-foreground/30" />
          <p className="font-sans text-sm text-muted-foreground">No content assigned to {folderName} yet.</p>
          <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5 mt-2" onClick={onAddContent}>
            <Upload className="h-3.5 w-3.5" />
            Add content
          </Button>
        </div>
      ) : (
        <ContentGroups docs={folderDocs} />
      )}
    </motion.div>
  );
}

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

function YouTubeUpload({ onDone }: { onDone: (docIds: number[]) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestYoutube = useIngestYoutube();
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
            { id: WORKSPACE_MENTOR_ID, data: { url, title: undefined } },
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
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(WORKSPACE_MENTOR_ID) });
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
          {running ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Processing…</> : <><Youtube className="mr-2 h-4 w-4" />Extract Transcripts</>}
        </Button>
      </div>
    </div>
  );
}

function ContentUpload({ category, onDone }: { category: Exclude<Category, "youtube">; onDone: (docIds: number[]) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestText = useIngestText();
  const [textTitle, setTextTitle] = useState("");
  const [textContent, setTextContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(WORKSPACE_MENTOR_ID) });

  const handleTextSubmit = () => {
    if (!textTitle.trim() || textContent.trim().length < 50) return;
    ingestText.mutate(
      { id: WORKSPACE_MENTOR_ID, data: { title: textTitle.trim(), content: textContent.trim() } },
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

      const res = await fetch(`/api/mentors/${WORKSPACE_MENTOR_ID}/ingest/file`, {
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

  const label = CATEGORIES.find(c => c.id === category)?.label ?? category;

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
          {file ? (
            <p className="text-sm font-medium text-foreground">{file.name}</p>
          ) : (
            <>
              <p className="text-sm font-medium text-foreground">Click to upload a file</p>
              <p className="text-xs text-muted-foreground mt-1">PDF, TXT, DOCX, MD supported · up to 50 MB</p>
            </>
          )}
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
            {uploading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Uploading…</> : <><Upload className="mr-2 h-4 w-4" />Upload to {label}</>}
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
            {ingestText.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Processing…</> : <><FileText className="mr-2 h-4 w-4" />Add to {label}</>}
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
}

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

  const { folders } = useFolders();
  const { map: docFolderMap, assignToFolder, getDocIdsForFolder } = useDocumentFolders();

  const params = new URLSearchParams(search);
  const viewParam = params.get("view");
  const activeFolderId = params.get("folder");
  const inPeopleView = viewParam === "people";
  const activeFolder = activeFolderId ? folders.find(f => f.id === activeFolderId) : null;

  const { data: documents, isLoading: docsLoading } = useListDocuments(WORKSPACE_MENTOR_ID, {
    query: { queryKey: getListDocumentsQueryKey(WORKSPACE_MENTOR_ID) }
  });

  const { data: conversations, isLoading: convsLoading } = useListConversations(WORKSPACE_MENTOR_ID, {
    query: { queryKey: getListConversationsQueryKey(WORKSPACE_MENTOR_ID) }
  });

  const deleteConversation = useDeleteConversation();
  const hasDocuments = documents && documents.length > 0;

  const handleAsk = async () => {
    const q = question.trim();
    if (!q || isCreating) return;
    setIsCreating(true);
    try {
      const res = await fetch(`/api/mentors/${WORKSPACE_MENTOR_ID}/conversations`, {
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
        queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey(WORKSPACE_MENTOR_ID) });
        toast({ title: "Session deleted" });
      }
    });
  };

  const handleUploadDone = (docIds: number[]) => {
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

  const activeCategory = CATEGORIES.find(c => c.id === openCategory);
  const dialogOpen = openCategory !== null || pendingDocIds !== null;

  const promptLabel = activeFolder
    ? `Ask about ${activeFolder.name}`
    : inPeopleView
    ? "Ask your knowledge base"
    : "Ask your knowledge base";

  return (
    <div className="flex flex-col min-h-[calc(100vh-57px)]">
      {/* Hero / Prompt */}
      <div className="flex flex-col items-center justify-center px-4 pt-14 pb-10">
        <motion.div
          className="w-full max-w-2xl space-y-7 text-center"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className="space-y-2">
            <h1 className="text-4xl md:text-5xl font-serif text-foreground tracking-tight">
              {promptLabel}
            </h1>
            <p className="text-muted-foreground font-sans text-sm md:text-base">
              {hasDocuments
                ? "Your knowledge base is ready. Ask anything grounded in what you've uploaded."
                : "Add content below, then ask questions grounded strictly in that material."}
            </p>
          </div>

          <div className="relative w-full">
            <Textarea
              ref={textareaRef}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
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

      {/* Main content area */}
      <AnimatePresence mode="wait">
        {inPeopleView && activeFolder ? (
          // Drill-down: specific person's content
          <FolderView
            key={`folder-${activeFolderId}`}
            folderId={activeFolderId!}
            folderName={activeFolder.name}
            documents={(documents ?? []) as DocItem[]}
            folderDocIds={getDocIdsForFolder(activeFolderId!)}
            onBack={() => setLocation("/?view=people")}
            onAddContent={() => setOpenCategory("others")}
          />
        ) : inPeopleView ? (
          // People hub: all folders + all content
          <PeopleHubView
            key="people-hub"
            folders={folders}
            allDocs={(documents ?? []) as DocItem[]}
            docFolderMap={docFolderMap}
            onFolderClick={(id) => setLocation(`/?view=people&folder=${encodeURIComponent(id)}`)}
            onAddContent={() => setOpenCategory("others")}
          />
        ) : (
          // Default home: 4 category boxes + sessions
          <motion.div
            key="home"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="max-w-4xl mx-auto w-full px-4 pb-12"
          >
            <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-4">
              Add to knowledge base
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {CATEGORIES.map(cat => (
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

            {/* Sessions */}
            {(convsLoading || (conversations && conversations.length > 0)) && (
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
                    {conversations!.slice().reverse().map((conv) => (
                      <div key={conv.id} className="group relative flex items-center">
                        <Link href={`/conversations/${conv.id}`} className="flex-1">
                          <div className="flex items-center justify-between p-4 bg-card/60 border border-border/40 rounded-lg hover:bg-card/80 hover:border-primary/30 transition-all cursor-pointer pr-12">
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
                                <AlertDialogAction onClick={() => handleDeleteConversation(conv.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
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
      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) closeDialog(); }}>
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
                  {activeCategory && (
                    <span className="text-muted-foreground">{activeCategory.icon}</span>
                  )}
                  <DialogTitle className="font-serif text-xl">
                    Add to {activeCategory?.label}
                  </DialogTitle>
                </div>
                <DialogDescription className="font-sans text-sm">
                  {activeCategory?.description}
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
            ) : openCategory !== null ? (
              <motion.div key={openCategory} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <ContentUpload category={openCategory} onDone={handleUploadDone} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </DialogContent>
      </Dialog>
    </div>
  );
}
