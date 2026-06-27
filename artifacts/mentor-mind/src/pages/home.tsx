import { useState, useRef, useEffect } from "react";
import { useLocation, useSearch, Link } from "wouter";
import { posthog } from "@/lib/posthog";
import {
  useListDocuments,
  useListConversations,
  useDeleteConversation,
  useDeleteDocument,
  getListDocumentsQueryKey,
  getListConversationsQueryKey,
  getListFolderAssignmentsQueryKey,
  getListFoldersQueryKey,
  researchFolder as researchFolderApi,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight, FileText, Youtube, Loader2, Trash2,
  MessageSquare, CalendarDays, CheckCircle2, XCircle,
  Upload, BookOpen, Newspaper, MoreHorizontal,
  User, Globe, Users, ChevronLeft, Pencil, GripVertical, Download,
  ChevronDown, ChevronUp, RefreshCw, Mic, BarChart2,
  Home as HomeIcon,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useFolderOrder } from "@/hooks/use-folder-order";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { InsightsView } from "@/components/insights-view";
import { useDocumentFolders } from "@/hooks/use-document-folders";
import { useDocumentCategories } from "@/hooks/use-document-categories";
import { useWorkspace } from "@/hooks/use-workspace";
import { useAddPersonWizard } from "@/contexts/add-person-wizard-context";
import {
  type Category,
  type Job,
  TwitterXIcon,
  isYoutubeUrl,
  extractUrls,
  UPLOAD_CATEGORIES,
  YouTubeUpload,
  TwitterUpload,
  OthersUpload,
  ContentUpload,
} from "@/components/upload-forms";

interface DocItem {
  id: number;
  title: string;
  sourceType: string;
  status: string;
  url?: string | null;
  isAudioRecording?: boolean;
  errorMessage?: string | null;
}

function formatIndexError(msg: string | null | undefined): string | null {
  if (!msg) return null;
  const clean = msg.replace(/^Error:\s*/i, "").replace(/^APIConnectionTimeoutError:\s*/i, "").trim();
  return clean.length > 120 ? clean.slice(0, 117) + "…" : clean;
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


function getStatusIcon(status: string) {
  switch (status) {
    case "processing": return <Loader2 className="h-3 w-3 animate-spin text-amber-500 shrink-0" />;
    case "ready": return <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />;
    case "failed": return <XCircle className="h-3 w-3 text-destructive shrink-0" />;
    default: return null;
  }
}


function getCategoryAccent(cat: Category) {
  return BROWSE_CATEGORIES.find(c => c.id === cat)?.accent ?? "text-muted-foreground";
}

// --- SORTABLE FOLDER CARD ---
function SortableFolderCard({
  folder,
  count,
  processingCount,
  onFolderClick,
  onRenameOpen,
  onDeleteOpen,
  onRefreshResearch,
}: {
  folder: { id: string; name: string; researchStatus: "idle" | "researching"; createdAt: string };
  count: number;
  processingCount: number;
  onFolderClick: (id: string) => void;
  onRenameOpen: (folder: { id: string; name: string }) => void;
  onDeleteOpen: (folder: { id: string; name: string }) => void;
  onRefreshResearch: (folder: { id: string; name: string; researchStatus: "idle" | "researching" }) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: folder.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : undefined,
    zIndex: isDragging ? 10 : undefined,
  };

  const isRefreshing = folder.researchStatus === "researching";
  const ageMs = new Date().getTime() - new Date(folder.createdAt).getTime();
  const isFindingSources = (count === 0 && ageMs < 2 * 60 * 1000) || isRefreshing;
  const isIndexing = !isRefreshing && processingCount > 0;
  const indexedCount = count - processingCount;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group relative flex flex-col items-start gap-3 p-4 rounded-xl border border-border/40 bg-card/40 text-left hover:border-primary/40 hover:bg-card/60 transition-colors cursor-pointer"
      onClick={() => onFolderClick(folder.id)}
    >
      <div className="flex items-center justify-between w-full">
        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
          <User className="h-4 w-4 text-primary/60" />
        </div>
        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
          {/* drag handle */}
          <button
            {...attributes}
            {...listeners}
            className="h-6 w-6 flex items-center justify-center rounded-md text-muted-foreground/30 hover:text-muted-foreground hover:bg-accent/60 opacity-0 group-hover:opacity-100 transition-all touch-none"
            aria-label="Drag to reorder"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
          {count > 0 && !isIndexing && (
            <span className="text-xs font-sans text-muted-foreground group-hover:opacity-0 transition-opacity">
              {count}
            </span>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="h-6 w-6 flex items-center justify-center rounded-md text-muted-foreground/50 hover:text-foreground hover:bg-accent/60 opacity-0 group-hover:opacity-100 transition-all focus:opacity-100"
                aria-label="More options"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="font-sans text-sm">
              <DropdownMenuItem
                className="gap-2 cursor-pointer"
                onClick={() => onRenameOpen(folder)}
              >
                <Pencil className="h-3.5 w-3.5" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                className="gap-2 cursor-pointer"
                onClick={() => onRefreshResearch(folder)}
                disabled={isRefreshing}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
                Refresh research
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2 cursor-pointer text-destructive focus:text-destructive"
                onClick={() => onDeleteOpen(folder)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div>
        <p className="font-serif text-sm font-medium text-foreground">{folder.name}</p>
        {isFindingSources ? (
          <p className="flex items-center gap-1 text-[10px] font-sans text-primary/60 mt-0.5">
            <Loader2 className="h-2.5 w-2.5 animate-spin" />
            Researching…
          </p>
        ) : isIndexing ? (
          <p className="flex items-center gap-1 text-[10px] font-sans text-amber-500/80 mt-0.5">
            <Loader2 className="h-2.5 w-2.5 animate-spin" />
            Indexing {indexedCount} / {count} sources
          </p>
        ) : (
          <p className="text-[10px] font-sans text-muted-foreground/50 mt-0.5">
            {count > 0 ? `${count} item${count !== 1 ? "s" : ""}` : "No content yet"}
          </p>
        )}
      </div>
    </div>
  );
}

// --- PEOPLE HUB (all persons grid) ---
function PeopleHubView({
  folders,
  isLoading,
  allDocs,
  docFolderMap,
  onFolderClick,
  onAddContent,
  onAddPerson,
  onRenameFolder,
  onDeleteFolder,
}: {
  folders: { id: string; name: string; researchStatus: "idle" | "researching"; createdAt: string }[];
  isLoading: boolean;
  allDocs: DocItem[];
  docFolderMap: Record<number, string[]>;
  onFolderClick: (id: string) => void;
  onAddContent: () => void;
  onAddPerson: () => void;
  onRenameFolder: (id: string, newName: string) => void;
  onDeleteFolder: (id: string) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [renamingFolder, setRenamingFolder] = useState<{ id: string; name: string } | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [deletingFolder, setDeletingFolder] = useState<{ id: string; name: string } | null>(null);

  const folderIds = folders.map(f => f.id);
  const { orderedIds, setOrder } = useFolderOrder(folderIds);
  const orderedFolders = orderedIds
    .map(id => folders.find(f => f.id === id))
    .filter((f): f is { id: string; name: string; researchStatus: "idle" | "researching"; createdAt: string } => f !== undefined);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = orderedIds.indexOf(String(active.id));
    const newIndex = orderedIds.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    const next = [...orderedIds];
    next.splice(oldIndex, 1);
    next.splice(newIndex, 0, String(active.id));
    setOrder(next);
  };

  const getCount = (folderId: string) =>
    Object.values(docFolderMap).filter(fids => fids.includes(folderId)).length;

  const getProcessingCount = (folderId: string) =>
    Object.entries(docFolderMap)
      .filter(([, fids]) => fids.includes(folderId))
      .filter(([docId]) => {
        const doc = allDocs.find(d => d.id === Number(docId));
        return doc?.status === "processing";
      }).length;

  const handleRenameOpen = (folder: { id: string; name: string }) => {
    setRenamingFolder(folder);
    setRenameInput(folder.name);
  };

  const handleRenameConfirm = () => {
    if (!renamingFolder || !renameInput.trim()) return;
    onRenameFolder(renamingFolder.id, renameInput.trim());
    toast({ title: "Renamed", description: `"${renamingFolder.name}" renamed to "${renameInput.trim()}".` });
    setRenamingFolder(null);
    setRenameInput("");
  };

  const handleDeleteConfirm = () => {
    if (!deletingFolder) return;
    onDeleteFolder(deletingFolder.id);
    toast({ title: "Deleted", description: `"${deletingFolder.name}" has been removed.` });
    setDeletingFolder(null);
  };

  const handleRefreshResearch = (folder: { id: string; name: string; researchStatus: "idle" | "researching" }) => {
    if (folder.researchStatus === "researching") return;
    toast({ title: "Refreshing research", description: `Finding new content for ${folder.name}…` });
    researchFolderApi(Number(folder.id), { name: folder.name })
      .then(() => {
        queryClient.invalidateQueries({ queryKey: getListFoldersQueryKey() });
      })
      .catch(() => {
        toast({ title: "Research failed", description: `Could not refresh research for ${folder.name}.`, variant: "destructive" });
      });
  };

  if (isLoading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="max-w-4xl mx-auto w-full px-4 pb-12"
      >
        <div className="flex items-center gap-2 mb-4">
          <Skeleton className="h-4 w-4 rounded" />
          <Skeleton className="h-3 w-16 rounded" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex flex-col items-start gap-3 p-4 rounded-xl border border-border/40 bg-card/40">
              <div className="flex items-center justify-between w-full">
                <Skeleton className="h-8 w-8 rounded-full" />
              </div>
              <div className="w-full space-y-1.5">
                <Skeleton className="h-3.5 w-3/4 rounded" />
                <Skeleton className="h-2.5 w-1/2 rounded" />
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    );
  }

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
          <Button onClick={onAddPerson} className="gap-2">
            <Users className="h-4 w-4" />
            Add your first person
          </Button>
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
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="font-sans text-xs gap-1.5 text-muted-foreground hover:text-foreground" onClick={onAddPerson}>
            <Users className="h-3.5 w-3.5" />
            Add person
          </Button>
          <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5" onClick={onAddContent}>
            <Upload className="h-3.5 w-3.5" />
            Add content
          </Button>
        </div>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={orderedIds} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {orderedFolders.map(folder => (
              <SortableFolderCard
                key={folder.id}
                folder={folder}
                count={getCount(folder.id)}
                processingCount={getProcessingCount(folder.id)}
                onFolderClick={onFolderClick}
                onRenameOpen={handleRenameOpen}
                onDeleteOpen={setDeletingFolder}
                onRefreshResearch={handleRefreshResearch}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {allDocs.length > 0 && (
        <div className="mt-10">
          <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-4">
            All uploaded content
          </p>
          <div className="space-y-1.5">
            {allDocs.map(doc => {
              const assignedFolderIds = docFolderMap[doc.id] ?? [];
              const assignedFolders = assignedFolderIds
                .map(fid => folders.find(f => f.id === fid))
                .filter((f): f is NonNullable<typeof f> => f !== undefined);
              return (
                <div key={doc.id} className="flex items-center gap-3 px-3 py-2.5 bg-card/40 border border-border/30 rounded-lg">
                  <span className="text-muted-foreground/60 shrink-0">
                    {doc.sourceType === "youtube" ? <Youtube className="h-3.5 w-3.5" /> :
                     doc.sourceType === "url" ? <Globe className="h-3.5 w-3.5" /> :
                     doc.sourceType === "twitter" ? <TwitterXIcon className="h-3.5 w-3.5" /> :
                     <FileText className="h-3.5 w-3.5" />}
                  </span>
                  <span className="flex-1 min-w-0 text-sm font-sans text-foreground/90 truncate">{doc.title}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {assignedFolders.map(f => (
                      <button
                        key={f.id}
                        onClick={() => onFolderClick(f.id)}
                        className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 hover:bg-primary/20 border border-primary/20 hover:border-primary/40 transition-colors text-[10px] font-sans text-primary/70 hover:text-primary"
                        title={`View ${f.name}`}
                      >
                        <User className="h-2.5 w-2.5" />
                        {f.name}
                      </button>
                    ))}
                  </div>
                  {getStatusIcon(doc.status)}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Rename dialog */}
      <Dialog open={renamingFolder !== null} onOpenChange={open => { if (!open) setRenamingFolder(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-serif">Rename person</DialogTitle>
            <DialogDescription className="font-sans text-sm">
              Enter a new name for this folder.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <Input
              value={renameInput}
              onChange={e => setRenameInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") handleRenameConfirm(); }}
              placeholder="Name"
              className="font-sans"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" className="font-sans" onClick={() => setRenamingFolder(null)}>
                Cancel
              </Button>
              <Button size="sm" className="font-sans" onClick={handleRenameConfirm} disabled={!renameInput.trim()}>
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog */}
      <AlertDialog open={deletingFolder !== null} onOpenChange={open => { if (!open) setDeletingFolder(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">Delete "{deletingFolder?.name}"?</AlertDialogTitle>
            <AlertDialogDescription className="font-sans">
              This will permanently remove the person folder. Any content assigned to them will become unassigned.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="font-sans">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
}

// --- PERSON CATEGORY VIEW (4 cards for a specific person) ---
function PersonDetailView({
  folderId,
  folderName,
  folderNameLoading = false,
  initialCat,
  onBack,
  onAddContent,
  onCatChange,
}: {
  folderId: string;
  folderName: string;
  folderNameLoading?: boolean;
  initialCat: Category | null;
  onBack: () => void;
  onAddContent: (cat: Category) => void;
  onCatChange: (cat: Category) => void;
}) {
  const { getDocIdsForFolder, map: docFolderMap, isLoading: foldersLoading } = useDocumentFolders();
  const { folders } = useFolders();
  const { map: categoryMap, isLoading: categoriesLoading } = useDocumentCategories();
  const { mentorId } = useWorkspace();
  const { data: documents, isLoading: docsLoading } = useListDocuments(mentorId ?? 0, {
    query: { queryKey: getListDocumentsQueryKey(mentorId ?? 0), enabled: !!mentorId },
  });

  const isLoading = foldersLoading || categoriesLoading || docsLoading || folderNameLoading;
  const folderDocIds = getDocIdsForFolder(folderId);
  const folderDocs = (documents ?? []).filter(d => folderDocIds.has(d.id)) as DocItem[];

  // Compute which other people a document is also assigned to (excluding current person)
  const getAlsoIn = (docId: number): { id: string; name: string }[] => {
    const folderIds = docFolderMap[docId] ?? [];
    return folderIds
      .filter(fid => fid !== folderId)
      .map(fid => folders.find(f => f.id === fid))
      .filter((f): f is NonNullable<typeof f> => f != null);
  };

  // Infer category from stored value first, then fall back to sourceType
  const effectiveCat = (doc: DocItem): Category => {
    const stored = categoryMap[doc.id] as Category | undefined;
    if (stored && BROWSE_CATEGORIES.some(c => c.id === stored)) return stored;
    if (doc.sourceType === "youtube") return "youtube";
    if (doc.sourceType === "twitter") return "twitter";
    if (doc.sourceType === "url") return "articles";
    return "others";
  };

  const countForCat = (cat: Category) =>
    folderDocs.filter(d => effectiveCat(d) === cat).length;

  const defaultTab: Category =
    initialCat ??
    BROWSE_CATEGORIES.find(c => countForCat(c.id) > 0)?.id ??
    BROWSE_CATEGORIES[0].id;

  const [activeTab, setActiveTab] = useState<Category>(defaultTab);

  const handleTabChange = (val: string) => {
    const cat = val as Category;
    setActiveTab(cat);
    onCatChange(cat);
  };

  if (isLoading) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="max-w-4xl mx-auto w-full px-4 pb-12"
      >
        <div className="flex items-center gap-2 mb-5">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-3 w-3 rounded-full" />
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="flex items-center justify-between mb-4">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
        <div className="flex gap-2 mb-4">
          {[0,1,2,3,4].map(i => <Skeleton key={i} className="h-8 w-20 rounded-lg" />)}
        </div>
        <div className="space-y-2">
          {[0,1,2].map(i => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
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
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-5">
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

      {/* Header row */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-serif text-2xl text-foreground">{folderName}</h2>
        <Button
          size="sm"
          variant="outline"
          className="font-sans text-xs gap-1.5"
          onClick={() => onAddContent(activeTab)}
        >
          <Upload className="h-3.5 w-3.5" />
          Add Content
        </Button>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="mb-4 h-auto flex-wrap gap-1 bg-transparent p-0 justify-start">
          {BROWSE_CATEGORIES.map(cat => {
            const count = countForCat(cat.id);
            return (
              <TabsTrigger
                key={cat.id}
                value={cat.id}
                className="font-sans text-xs gap-1.5 data-[state=active]:bg-card data-[state=active]:shadow-sm rounded-lg px-3 py-1.5"
              >
                <span className={cn("shrink-0", cat.accent)}>{cat.icon}</span>
                {cat.label}
                {count > 0 && (
                  <span className="ml-0.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary/70 leading-none">
                    {count}
                  </span>
                )}
              </TabsTrigger>
            );
          })}
        </TabsList>

        {BROWSE_CATEGORIES.map(cat => {
          const catDocs = folderDocs.filter(d => effectiveCat(d) === cat.id);
          const meta = BROWSE_CATEGORIES.find(c => c.id === cat.id)!;
          return (
            <TabsContent key={cat.id} value={cat.id} className="mt-0">
              {catDocs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
                  <span className={cn("opacity-30", meta.accent)}>{meta.icon}</span>
                  <p className="font-sans text-sm text-muted-foreground">
                    No {meta.label.toLowerCase()} content for {folderName} yet.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="font-sans text-xs gap-1.5 mt-2"
                    onClick={() => onAddContent(cat.id)}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Add {meta.label}
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {catDocs.map(doc =>
                    cat.id === "youtube" ? (
                      <YoutubeDocCard key={doc.id} doc={doc} alsoIn={getAlsoIn(doc.id)} />
                    ) : cat.id === "twitter" ? (
                      <TwitterDocExpanded key={doc.id} doc={doc} onDeleted={() => {}} alsoIn={getAlsoIn(doc.id)} />
                    ) : doc.isAudioRecording ? (
                      <AudioDocCard key={doc.id} doc={doc} alsoIn={getAlsoIn(doc.id)} />
                    ) : (
                      <GenericDocCard key={doc.id} doc={doc} icon={meta.icon} iconAccent={meta.accent} alsoIn={getAlsoIn(doc.id)} />
                    )
                  )}
                </div>
              )}
            </TabsContent>
          );
        })}
      </Tabs>
    </motion.div>
  );
}

// --- ALSO-IN BADGES (shown on doc cards inside a person view when doc is shared) ---
function AlsoInBadges({ alsoIn }: { alsoIn: { id: string; name: string }[] }) {
  const [, setLocation] = useLocation();
  if (alsoIn.length === 0) return null;
  return (
    <div className="flex items-center gap-1 flex-wrap mt-1">
      <span className="text-[10px] font-sans text-muted-foreground/50">also in:</span>
      {alsoIn.map(f => (
        <button
          key={f.id}
          onClick={(e) => {
            e.stopPropagation();
            setLocation(`/app?view=people&folder=${encodeURIComponent(f.id)}`);
          }}
          className="text-[10px] font-sans text-primary/70 hover:text-primary bg-primary/8 hover:bg-primary/15 px-1.5 py-0.5 rounded-full border border-primary/15 hover:border-primary/30 transition-colors"
        >
          {f.name}
        </button>
      ))}
    </div>
  );
}

// --- GENERIC DOC CARD (text / url / file) ---
function GenericDocCard({ doc, icon, iconAccent, alsoIn = [] }: { doc: DocItem; icon: React.ReactNode; iconAccent: string; alsoIn?: { id: string; name: string }[] }) {
  const queryClient = useQueryClient();
  const { mentorId } = useWorkspace();
  const deleteDoc = useDeleteDocument();
  const [retrying, setRetrying] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!retrying || doc.status !== "processing") {
      if (retrying && doc.status !== "processing") setRetrying(false);
      return;
    }
    const timer = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    }, 5000);
    return () => clearInterval(timer);
  }, [retrying, doc.status, queryClient, mentorId]);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await fetch(`/api/documents/${doc.id}/reprocess`, { method: "POST" });
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    } catch {
      setRetrying(false);
    }
  };

  const canRetry = doc.sourceType === "url" && doc.status === "failed";

  return (
    <div className={cn("bg-card/40 border border-border/30 rounded-lg overflow-hidden", canRetry && "border-destructive/20")}>
      <div className="flex items-center gap-3 px-4 py-3 hover:bg-card/60 transition-colors">
        <span className={cn("shrink-0", iconAccent)}>{icon}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-sans text-foreground/90 truncate">{doc.title}</p>
          {doc.url && (
            <a
              href={doc.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-sans text-muted-foreground/60 hover:text-primary truncate block mt-0.5"
            >
              {doc.url}
            </a>
          )}
          <AlsoInBadges alsoIn={alsoIn} />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {getStatusIcon(doc.status)}
          {doc.status === "ready" && <span className="text-[10px] font-sans text-emerald-500">Indexed</span>}
          {doc.status === "processing" && <span className="text-[10px] font-sans text-amber-500 animate-pulse">Processing…</span>}
          {doc.status === "failed" && <span className="text-[10px] font-sans text-destructive">Failed</span>}
          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-sans text-muted-foreground">Delete?</span>
              <button
                onClick={() => deleteDoc.mutate({ id: doc.id }, {
                  onSuccess: () => {
                    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
                    queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
                  },
                })}
                disabled={deleteDoc.isPending}
                className="text-[11px] font-sans text-destructive hover:underline disabled:opacity-50"
              >Yes</button>
              <button onClick={() => setConfirmDelete(false)} className="text-[11px] font-sans text-muted-foreground hover:underline">No</button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDelete(true)}
              className="p-1 rounded text-muted-foreground/30 hover:text-destructive hover:bg-destructive/10 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      {doc.status === "failed" && formatIndexError(doc.errorMessage) && (
        <p className="px-4 pb-2 text-[10px] font-sans text-muted-foreground/70 leading-snug line-clamp-2">
          {formatIndexError(doc.errorMessage)}
        </p>
      )}
      {canRetry && (
        <div className="border-t border-destructive/10 flex">
          <button
            onClick={handleRetry}
            disabled={retrying}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 text-[11px] font-sans text-muted-foreground hover:text-amber-500 hover:bg-amber-500/5 transition-colors disabled:opacity-50"
          >
            {retrying
              ? <Loader2 className="h-3 w-3 animate-spin" />
              : <RefreshCw className="h-3 w-3" />}
            Retry indexing
          </button>
        </div>
      )}
    </div>
  );
}

// --- TWITTER DOC EXPANDED VIEW ---
function TwitterDocExpanded({ doc, onDeleted, alsoIn = [] }: { doc: DocItem; onDeleted: () => void; alsoIn?: { id: string; name: string }[] }) {
  const queryClient = useQueryClient();
  const deleteDoc = useDeleteDocument();
  const { mentorId } = useWorkspace();
  const [tweets, setTweets] = useState<{ date: string; text: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!retrying || doc.status !== "processing") {
      if (retrying && doc.status !== "processing") setRetrying(false);
      return;
    }
    const timer = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    }, 5000);
    return () => clearInterval(timer);
  }, [retrying, doc.status, queryClient, mentorId]);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await fetch(`/api/documents/${doc.id}/reprocess`, { method: "POST" });
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    } catch {
      setRetrying(false);
    }
  };

  useEffect(() => {
    if (doc.status !== "ready") return;
    setLoading(true);
    fetch(`/api/documents/${doc.id}/chunks`)
      .then(r => r.json())
      .then((data: { chunks: { content: string }[] }) => {
        // Deduplicate chunks — chunk overlap produces identical leading content
        const seenChunks = new Set<string>();
        const uniqueChunks = data.chunks.filter(c => {
          const key = c.content.slice(0, 120);
          if (seenChunks.has(key)) return false;
          seenChunks.add(key);
          return true;
        });

        const stripHeader = (s: string) =>
          s.replace(/^.*?@\w+[^[]*tweets\s*/i, "").trim();

        const allText = stripHeader(uniqueChunks.map(c => c.content).join(" "));
        const parsed: { date: string; text: string }[] = [];
        const dateRegex = /\[(\d{4}-\d{2}-\d{2})\]\s+((?:(?!\[\d{4}-\d{2}-\d{2}\]).)+)/g;
        for (const m of allText.matchAll(dateRegex)) {
          const text = m[2].trim();
          if (text.length > 0) parsed.push({ date: m[1], text });
        }

        if (parsed.length === 0) {
          // Old docs stored without dates — show each unique chunk as a card
          for (const chunk of uniqueChunks) {
            const t = stripHeader(chunk.content);
            if (t.length > 5) parsed.push({ date: "", text: t });
          }
        }

        // Final dedup pass — regex over joined overlapping text can yield duplicates
        const seen = new Set<string>();
        setTweets(parsed.filter(t => {
          const key = t.text.slice(0, 100);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [doc.id, doc.status]);

  const handleDelete = () => {
    deleteDoc.mutate({ id: doc.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
        queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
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
          {doc.status === "failed" && formatIndexError(doc.errorMessage) && (
            <p className="mt-0.5 text-[10px] font-sans text-muted-foreground/70 leading-snug line-clamp-2">
              {formatIndexError(doc.errorMessage)}
            </p>
          )}
          <AlsoInBadges alsoIn={alsoIn} />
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
        <div className="border-t border-destructive/10 flex">
          <button
            onClick={handleRetry}
            disabled={retrying}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-sans text-muted-foreground hover:text-amber-500 hover:bg-amber-500/5 transition-colors disabled:opacity-50"
          >
            {retrying
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <RefreshCw className="h-3.5 w-3.5" />}
            Retry indexing
          </button>
        </div>
      )}
    </div>
  );
}

// --- YOUTUBE DOC CARD ---
function YoutubeDocCard({ doc, alsoIn = [] }: { doc: DocItem; alsoIn?: { id: string; name: string }[] }) {
  const queryClient = useQueryClient();
  const { mentorId } = useWorkspace();
  const deleteDoc = useDeleteDocument();
  const [downloading, setDownloading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Poll the documents list every 5 s while this card triggered a re-process
  // and the doc is still in "processing" state. Stop once it's ready/failed.
  useEffect(() => {
    if (!reprocessing || doc.status !== "processing") {
      if (reprocessing && doc.status !== "processing") setReprocessing(false);
      return;
    }
    const timer = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    }, 5000);
    return () => clearInterval(timer);
  }, [reprocessing, doc.status, queryClient, mentorId]);

  const handleReprocess = async () => {
    setReprocessing(true);
    setExpanded(false);
    setTranscript(null);
    try {
      await fetch(`/api/documents/${doc.id}/reprocess`, { method: "POST" });
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    } catch {
      setReprocessing(false);
    }
  };

  const loadChunks = async (): Promise<string> => {
    if (transcript !== null) return transcript;
    setLoadingTranscript(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}/chunks`);
      const data = await res.json() as { chunks: { content: string; chunkIndex: number }[] };
      const sorted = [...data.chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
      const text = sorted.map(c => c.content).join("\n\n");
      setTranscript(text);
      return text;
    } catch {
      setTranscript("");
      return "";
    } finally {
      setLoadingTranscript(false);
    }
  };

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) loadChunks();
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const text = await loadChunks();
      const dateStr = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
      const paragraphs = text
        .split(/\n\n+/)
        .map(p => p.trim())
        .filter(Boolean)
        .map(p => `<p>${p.replace(/\n/g, "<br/>")}</p>`)
        .join("\n");
      const html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head><meta charset='utf-8'><title>${doc.title}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>90</w:Zoom></w:WordDocument></xml><![endif]-->
<style>body{font-family:Calibri,sans-serif;font-size:11pt;line-height:1.6;margin:2cm}h1{font-size:18pt}p{margin-bottom:8pt}</style>
</head>
<body>
<h1>${doc.title}</h1>
<p><b>Source:</b> <a href="${doc.url ?? ""}">${doc.url ?? "YouTube"}</a></p>
<p><b>Downloaded:</b> ${dateStr}</p>
<hr/>
${paragraphs}
</body></html>`;
      const blob = new Blob(["\ufeff", html], { type: "application/msword" });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${doc.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}-transcript.doc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      // silently ignore
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="rounded-xl border border-border/40 bg-card/50 overflow-hidden shadow-sm">
      {/* Title tile */}
      <div className="flex items-start gap-3 px-4 pt-4 pb-3">
        <div className="shrink-0 mt-0.5 h-8 w-8 rounded-lg bg-red-500/10 flex items-center justify-center">
          <Youtube className="h-4 w-4 text-red-500" />
        </div>
        <div className="flex-1 min-w-0">
          {doc.url ? (
            <a
              href={doc.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-semibold font-sans text-foreground hover:text-primary hover:underline line-clamp-2 leading-snug"
            >
              {doc.title}
            </a>
          ) : (
            <p className="text-sm font-semibold font-sans text-foreground line-clamp-2 leading-snug">{doc.title}</p>
          )}
          <div className="mt-1.5 flex items-center gap-1.5">
            {getStatusIcon(doc.status)}
            {doc.status === "ready" && <span className="text-[10px] font-sans text-emerald-500">Indexed</span>}
            {doc.status === "processing" && <span className="text-[10px] font-sans text-amber-500 animate-pulse">Processing…</span>}
            {doc.status === "failed" && <span className="text-[10px] font-sans text-destructive">Failed to index</span>}
          </div>
          {doc.status === "failed" && formatIndexError(doc.errorMessage) && (
            <p className="mt-1 text-[10px] font-sans text-muted-foreground/70 leading-snug line-clamp-2">
              {formatIndexError(doc.errorMessage)}
            </p>
          )}
          <AlsoInBadges alsoIn={alsoIn} />
        </div>
        {/* Delete control */}
        {confirmDelete ? (
          <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
            <span className="text-[11px] font-sans text-muted-foreground">Delete?</span>
            <button
              onClick={() => deleteDoc.mutate({ id: doc.id }, {
                onSuccess: () => {
                  queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
                  queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
                },
              })}
              disabled={deleteDoc.isPending}
              className="text-[11px] font-sans text-destructive hover:underline disabled:opacity-50"
            >Yes</button>
            <button onClick={() => setConfirmDelete(false)} className="text-[11px] font-sans text-muted-foreground hover:underline">No</button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmDelete(true)}
            className="shrink-0 mt-0.5 p-1 rounded text-muted-foreground/30 hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Action bar — when indexed */}
      {doc.status === "ready" && (
        <div className="border-t border-border/30 flex divide-x divide-border/30">
          <button
            onClick={handleToggle}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-sans text-muted-foreground hover:text-foreground hover:bg-muted/20 transition-colors"
          >
            {expanded
              ? <><ChevronUp className="h-3.5 w-3.5" />Hide transcript</>
              : <><ChevronDown className="h-3.5 w-3.5" />Read transcript</>}
          </button>
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-sans text-muted-foreground hover:text-primary hover:bg-primary/5 transition-colors disabled:opacity-50"
          >
            {downloading
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <Download className="h-3.5 w-3.5" />}
            Download notes
          </button>
          <button
            onClick={handleReprocess}
            title="Re-fetch transcript with real speaker names"
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 text-[12px] font-sans text-muted-foreground hover:text-amber-500 hover:bg-amber-500/5 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Action bar — when failed */}
      {doc.status === "failed" && (
        <div className="border-t border-border/30 flex">
          <button
            onClick={handleReprocess}
            disabled={reprocessing}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-sans text-muted-foreground hover:text-amber-500 hover:bg-amber-500/5 transition-colors disabled:opacity-50"
          >
            {reprocessing
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <RefreshCw className="h-3.5 w-3.5" />}
            Retry indexing
          </button>
        </div>
      )}

      {/* Transcript panel */}
      {expanded && doc.status === "ready" && (
        <div className="border-t border-border/20 px-4 py-3 bg-muted/5">
          {loadingTranscript ? (
            <div className="space-y-2 py-1 animate-pulse">
              {[95, 88, 92, 75, 60].map((w, i) => (
                <div key={i} className="h-2 bg-muted/30 rounded" style={{ width: `${w}%` }} />
              ))}
            </div>
          ) : transcript ? (
            <div className="max-h-72 overflow-y-auto pr-1">
              <p className="text-xs font-sans text-foreground/75 leading-relaxed whitespace-pre-wrap">{transcript}</p>
            </div>
          ) : (
            <p className="text-xs font-sans text-muted-foreground">No transcript content found.</p>
          )}
        </div>
      )}
    </div>
  );
}

// --- AUDIO DOC CARD ---
function AudioDocCard({ doc, alsoIn = [] }: { doc: DocItem; alsoIn?: { id: string; name: string }[] }) {
  const queryClient = useQueryClient();
  const { mentorId } = useWorkspace();
  const deleteDoc = useDeleteDocument();
  const [reprocessing, setReprocessing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Poll every 5 s while this card triggered a re-process and doc is still processing
  useEffect(() => {
    if (!reprocessing || doc.status !== "processing") {
      if (reprocessing && doc.status !== "processing") setReprocessing(false);
      return;
    }
    const timer = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    }, 5000);
    return () => clearInterval(timer);
  }, [reprocessing, doc.status, queryClient, mentorId]);

  const handleReprocess = async () => {
    setReprocessing(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}/reprocess-audio`, { method: "POST" });
      if (!res.ok) throw new Error("Request failed");
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    } catch {
      setReprocessing(false);
    }
  };

  return (
    <div className="rounded-xl border border-border/40 bg-card/50 overflow-hidden shadow-sm">
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="shrink-0 h-8 w-8 rounded-lg bg-violet-500/10 flex items-center justify-center">
          <Mic className="h-4 w-4 text-violet-500" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold font-sans text-foreground truncate">{doc.title}</p>
          <div className="mt-1 flex items-center gap-1.5">
            {getStatusIcon(doc.status)}
            {doc.status === "ready" && <span className="text-[10px] font-sans text-emerald-500">Indexed</span>}
            {doc.status === "processing" && <span className="text-[10px] font-sans text-amber-500 animate-pulse">Processing…</span>}
            {doc.status === "failed" && <span className="text-[10px] font-sans text-destructive">Failed to index</span>}
          </div>
          {doc.status === "failed" && formatIndexError(doc.errorMessage) && (
            <p className="mt-1 text-[10px] font-sans text-muted-foreground/70 leading-snug line-clamp-2">
              {formatIndexError(doc.errorMessage)}
            </p>
          )}
          <AlsoInBadges alsoIn={alsoIn} />
        </div>
        {(doc.status === "ready" || doc.status === "failed") && (
          <button
            onClick={handleReprocess}
            disabled={reprocessing}
            title={doc.status === "ready" ? "Re-diarize transcript with real speaker names" : "Retry indexing"}
            className="shrink-0 flex items-center justify-center h-8 w-8 rounded-lg text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10 transition-colors disabled:opacity-50"
          >
            {reprocessing
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <RefreshCw className="h-3.5 w-3.5" />}
          </button>
        )}
        {confirmDelete ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-sans text-muted-foreground">Delete?</span>
            <button
              onClick={() => deleteDoc.mutate({ id: doc.id }, {
                onSuccess: () => {
                  queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
                  queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
                },
              })}
              disabled={deleteDoc.isPending}
              className="text-[11px] font-sans text-destructive hover:underline disabled:opacity-50"
            >Yes</button>
            <button onClick={() => setConfirmDelete(false)} className="text-[11px] font-sans text-muted-foreground hover:underline">No</button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmDelete(true)}
            className="shrink-0 flex items-center justify-center h-8 w-8 rounded-lg text-muted-foreground/30 hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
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
  const { open: openWizard } = useAddPersonWizard();

  const { folders, isLoading: foldersLoading, renameFolder, deleteFolder } = useFolders();
  const { map: docFolderMap, assignToFolder, removeFolderAssignments } = useDocumentFolders();
  const { saveCategory } = useDocumentCategories();

  const params = new URLSearchParams(search);
  const viewParam = params.get("view");
  const activeFolderId = params.get("folder");
  const activeCat = params.get("cat") as Category | null;
  const inPeopleView = viewParam === "people";
  const inInsightsView = viewParam === "insights";
  const activeFolder = activeFolderId ? folders.find(f => f.id === activeFolderId) : null;

  const { data: documents, isLoading: docsLoading } = useListDocuments(mentorId ?? 0, {
    query: {
      queryKey: getListDocumentsQueryKey(mentorId ?? 0),
      enabled: !!mentorId,
      refetchInterval: (query) => {
        const docs = query.state.data;
        if (Array.isArray(docs) && docs.some((d: { status: string }) => d.status === "processing")) {
          return 3000;
        }
        return false;
      },
    }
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
      posthog.capture("conversation_started", {
        mentor_id: mentorId,
        initial_question_length: q.length,
      });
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
      posthog.capture("document_added", {
        type: openCategory,
        mentor_id: mentorId,
        title: null,
        doc_count: docIds.length,
      });
    }
    setOpenCategory(null);
    if (docIds.length > 0) setPendingDocIds(docIds);
  };

  const handleFolderAssign = (folderId: string) => {
    if (pendingDocIds && pendingDocIds.length > 0) {
      assignToFolder(pendingDocIds, folderId);
      const personName = folders.find(f => f.id === folderId)?.name ?? folderId;
      toast({ title: "Assigned", description: `Content added to ${personName}.` });
      posthog.capture("document_assigned", {
        person_name: personName,
        folder_id: folderId,
        mentor_id: mentorId,
        doc_count: pendingDocIds.length,
      });
    }
    setPendingDocIds(null);
  };

  const closeDialog = () => { setOpenCategory(null); setPendingDocIds(null); };

  const dialogOpen = openCategory !== null || pendingDocIds !== null;
  const activeUploadCat = UPLOAD_CATEGORIES.find(c => c.id === openCategory);


  if (workspaceLoading || !mentorId) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100dvh-57px)]">
        <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-[calc(100dvh-57px)]">
      {/* Hero / Prompt — only show on home view, not on people/insights/person detail */}
      {!inPeopleView && !inInsightsView && (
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
                : foldersLoading
                  ? "\u00A0"
                  : folders.length === 0
                    ? "Build your Inner Council"
                    : "Ask your Inner Council"}
            </h1>
            <p className="text-muted-foreground font-sans text-sm md:text-base">
              {foldersLoading
                ? "\u00A0"
                : folders.length === 0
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
      )}

      {/* View tabs — Home / People / Insights */}
      {!activeFolderId && (
        <div className="max-w-4xl mx-auto w-full px-4 pt-2 pb-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-muted/50 border border-border/30">
            <button
              onClick={() => setLocation("/app")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-sans font-medium transition-colors",
                !inPeopleView && !inInsightsView
                  ? "bg-background text-foreground shadow-sm border border-border/40"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <HomeIcon className="h-3 w-3" />
              Home
            </button>
            <button
              onClick={() => setLocation("/app?view=people")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-sans font-medium transition-colors",
                inPeopleView
                  ? "bg-background text-foreground shadow-sm border border-border/40"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Users className="h-3 w-3" />
              People
            </button>
            <button
              onClick={() => setLocation("/app?view=insights")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-sans font-medium transition-colors",
                inInsightsView
                  ? "bg-background text-foreground shadow-sm border border-border/40"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <BarChart2 className="h-3 w-3" />
              Insights
            </button>
          </div>
        </div>
      )}

      {/* Routed content area */}
      <AnimatePresence mode="wait">
        {inPeopleView && activeFolderId ? (
          // Person detail: tabbed view (tabs replace old 2-level card→list nav)
          <PersonDetailView
            key={`person-${activeFolderId}`}
            folderId={activeFolderId!}
            folderName={activeFolder?.name ?? ""}
            folderNameLoading={foldersLoading && !activeFolder}
            initialCat={activeCat}
            onBack={() => setLocation("/app?view=people")}
            onAddContent={(cat) => setOpenCategory(cat)}
            onCatChange={(cat) =>
              setLocation(`/app?view=people&folder=${encodeURIComponent(activeFolderId!)}&cat=${cat}`)
            }
          />
        ) : inPeopleView ? (
          // Level 1: all people cards
          <PeopleHubView
            key="people-hub"
            folders={folders}
            isLoading={foldersLoading}
            allDocs={(documents ?? []) as DocItem[]}
            docFolderMap={docFolderMap}
            onFolderClick={(id) => setLocation(`/app?view=people&folder=${encodeURIComponent(id)}`)}
            onAddContent={() => setOpenCategory("others")}
            onAddPerson={openWizard}
            onRenameFolder={(id, newName) => renameFolder(id, newName)}
            onDeleteFolder={(id) => { deleteFolder(id); removeFolderAssignments(id); }}
          />
        ) : inInsightsView ? (
          <motion.div
            key="insights"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <InsightsView />
          </motion.div>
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
            {!foldersLoading && folders.length === 0 && (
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
                  <Button onClick={openWizard} className="gap-2">
                    <Users className="h-4 w-4" />
                    Add your first person
                  </Button>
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

            {foldersLoading ? (
              <>
                <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-4">
                  Add to knowledge base
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}
                </div>
              </>
            ) : folders.length > 0 && (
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

            {(foldersLoading || folders.length > 0) && (foldersLoading || convsLoading || (conversations && conversations.length > 0)) && (
              <div className="mt-10">
                <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground mb-4">
                  Recent sessions
                </p>
                {(foldersLoading || convsLoading) ? (
                  <div className="space-y-2">
                    {[1, 2].map(i => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {conversations!.slice().reverse().map(conv => (
                      <div key={conv.id} className="group relative flex items-center">
                        <div
                          role="link"
                          tabIndex={0}
                          onClick={() => setLocation(`/conversations/${conv.id}`)}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setLocation(`/conversations/${conv.id}`); }}
                          className="flex-1 cursor-pointer"
                        >
                          <div className="flex items-center p-4 bg-card/60 border border-border/40 rounded-lg hover:bg-card/80 hover:border-primary/30 transition-all pr-12">
                            <div className="min-w-0 flex-1">
                              <p className="font-serif text-sm text-foreground truncate">{conv.title}</p>
                              <div className="flex items-center gap-3 mt-1 text-[11px] font-sans text-muted-foreground flex-wrap">
                                <span className="flex items-center gap-1">
                                  <CalendarDays className="h-3 w-3" />
                                  {format(new Date(conv.createdAt), "MMM d, yyyy")}
                                </span>
                                <span className="flex items-center gap-1">
                                  <MessageSquare className="h-3 w-3" />
                                  {conv.messageCount} messages
                                </span>
                                {conv.people && conv.people.length > 0 && (
                                  <>
                                    <span className="text-[10px] text-muted-foreground/30">·</span>
                                    {conv.people.map(p => (
                                      <button
                                        key={p.folderId}
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); setLocation(`/people/${p.folderId}`); }}
                                        className="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-1.5 py-0.5 rounded-full bg-primary/8 text-primary/70 border border-primary/15 hover:bg-primary/15 hover:text-primary transition-colors"
                                      >
                                        <User className="h-2.5 w-2.5" />
                                        {p.name}
                                      </button>
                                    ))}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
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

    </div>
  );
}
