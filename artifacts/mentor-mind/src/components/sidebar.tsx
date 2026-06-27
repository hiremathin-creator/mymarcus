import { useState, useRef, useEffect } from "react";
import { useLocation, useSearch, useRoute } from "wouter";
import { X, Plus, Pencil, Trash2, User, Users, MessageSquare } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useFolders } from "@/hooks/use-folders";
import { useDocumentFolders } from "@/hooks/use-document-folders";
import { useAddPersonWizard } from "@/contexts/add-person-wizard-context";
import { useWorkspace } from "@/hooks/use-workspace";
import { useListConversations, getListConversationsQueryKey, useGetUsage } from "@workspace/api-client-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface SidebarProps {
  isOpen: boolean;
  isMobile: boolean;
  onClose: () => void;
}

interface FolderRowProps {
  id: string;
  name: string;
  isActive: boolean;
  docCount: number;
  isMobile: boolean;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onClick: () => void;
}

function FolderRow({ id, name, isActive, docCount, isMobile, onRename, onDelete, onClick }: FolderRowProps) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(name);
  const [hovered, setHovered] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const save = () => {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== name) onRename(id, trimmed);
    else setEditName(name);
    setEditing(false);
  };

  const showActions = isMobile || hovered;

  return (
    <div
      className={cn(
        "group flex items-center gap-2 px-2 mx-1 rounded-md transition-colors cursor-pointer select-none",
        isMobile ? "py-2.5 min-h-[44px]" : "py-[6px]",
        isActive
          ? "bg-primary/10 text-primary"
          : "hover:bg-accent/50 text-foreground/80"
      )}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => { if (!editing) onClick(); }}
    >
      <User className={cn("h-3.5 w-3.5 shrink-0", isActive ? "text-primary" : "text-primary/50")} />

      {editing ? (
        <input
          ref={inputRef}
          value={editName}
          onChange={e => setEditName(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") { setEditName(name); setEditing(false); }
          }}
          onBlur={save}
          onClick={e => e.stopPropagation()}
          className="flex-1 min-w-0 bg-transparent border-b border-primary/60 text-xs font-sans outline-none text-foreground pb-0.5"
        />
      ) : (
        <span
          className={cn("flex-1 min-w-0 truncate text-xs font-sans", isActive ? "text-primary font-medium" : "text-foreground/80")}
          onDoubleClick={e => { if (!isMobile) { e.stopPropagation(); setEditing(true); } }}
        >
          {name}
        </span>
      )}

      {docCount > 0 && !showActions && !editing && (
        <span className={cn("text-[10px] font-sans shrink-0", isActive ? "text-primary/70" : "text-muted-foreground/50")}>
          {docCount}
        </span>
      )}

      {showActions && !editing && (
        <div className="flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
          <button
            onClick={e => { e.stopPropagation(); setEditing(true); }}
            className={cn(
              "rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors",
              isMobile ? "p-1.5" : "p-0.5"
            )}
            title="Rename"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            onClick={e => { e.stopPropagation(); onDelete(id); }}
            className={cn(
              "rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors",
              isMobile ? "p-1.5" : "p-0.5"
            )}
            title="Delete"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}

const SOFT_QUESTION_CEILING = 500;

export function Sidebar({ isOpen, isMobile, onClose }: SidebarProps) {
  const { folders, isLoading: foldersLoading, renameFolder, deleteFolder } = useFolders();
  const { getDocIdsForFolder, removeFolderAssignments } = useDocumentFolders();
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  const { mentorId } = useWorkspace();
  const { data: conversations, isLoading: convsLoading } = useListConversations(mentorId ?? 0, {
    query: { queryKey: getListConversationsQueryKey(mentorId ?? 0), enabled: !!mentorId },
  });
  const { data: usage, isLoading: usageLoading } = useGetUsage();

  const handleDeleteFolder = (id: string) => {
    const folder = folders.find(f => f.id === id);
    if (folder) setPendingDelete({ id: folder.id, name: folder.name });
  };

  const handleDeleteConfirm = async () => {
    if (!pendingDelete) return;
    await removeFolderAssignments(pendingDelete.id);
    deleteFolder(pendingDelete.id);
    setPendingDelete(null);
  };

  const { open: openWizard } = useAddPersonWizard();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const activeFolderId = params.get("folder");
  const isInPeopleHub = params.get("view") === "people" || activeFolderId !== null;

  const [matchConv, convParams] = useRoute("/conversations/:id");
  const activeConvId = matchConv ? Number(convParams?.id) : null;

  const recentConvs = conversations ? [...conversations].reverse().slice(0, 20) : [];

  const handleAddPerson = () => {
    openWizard();
    if (isMobile) onClose();
  };

  const handleFolderClick = (id: string) => {
    setLocation(`/app?view=people&folder=${encodeURIComponent(id)}`);
    if (isMobile) onClose();
  };

  const handlePeopleClick = () => {
    setLocation("/app?view=people");
    if (isMobile) onClose();
  };

  const handleConvClick = (id: number) => {
    setLocation(`/conversations/${id}`);
    if (isMobile) onClose();
  };

  const sidebarContent = (
    <>
      <AlertDialog open={pendingDelete !== null} onOpenChange={open => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">Delete "{pendingDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription className="font-sans">
              This will remove the person and clear all their document assignments. This cannot be undone.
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

      {/* Header */}
      <div className="flex items-center justify-between px-3 h-10 border-b border-border/30 shrink-0">
        <span className="text-[10px] font-sans font-semibold uppercase tracking-widest text-muted-foreground">
          Library
        </span>
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            onClick={handleAddPerson}
            title="Add person"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            onClick={onClose}
            title="Close"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 py-2">
        {/* ── People ── */}
        <button
          onClick={handlePeopleClick}
          className={cn(
            "flex items-center gap-1.5 px-3 mb-1 w-full text-left rounded-sm transition-colors py-0.5",
            isInPeopleHub
              ? "text-primary"
              : "text-muted-foreground/50 hover:text-muted-foreground"
          )}
        >
          <Users className="h-2.5 w-2.5 shrink-0" />
          <span className="text-[9px] font-sans font-semibold uppercase tracking-widest">People</span>
        </button>

        {foldersLoading ? (
          <div className="px-2 mx-1 space-y-1 py-1">
            {[0, 1, 2].map(i => (
              <div key={i} className="flex items-center gap-2 py-1.5">
                <Skeleton className="h-3.5 w-3.5 rounded-full shrink-0" />
                <Skeleton className="h-3 flex-1 rounded" />
              </div>
            ))}
          </div>
        ) : folders.length === 0 ? (
          <p className="px-3 py-1.5 text-[11px] font-sans text-muted-foreground/50 italic">
            No people yet
          </p>
        ) : null}

        {folders.map(folder => (
          <FolderRow
            key={folder.id}
            id={folder.id}
            name={folder.name}
            isActive={activeFolderId === folder.id}
            docCount={getDocIdsForFolder(folder.id).size}
            isMobile={isMobile}
            onRename={renameFolder}
            onDelete={handleDeleteFolder}
            onClick={() => handleFolderClick(folder.id)}
          />
        ))}

        <button
          onClick={handleAddPerson}
          className={cn(
            "flex items-center gap-2 px-2 mx-1 w-[calc(100%-8px)] rounded-md text-muted-foreground/60 hover:text-muted-foreground hover:bg-accent/40 transition-colors",
            isMobile ? "py-2.5 min-h-[44px]" : "py-[6px]"
          )}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          <span className="text-xs font-sans">Add person</span>
        </button>

        {/* ── Divider ── */}
        <div className="mx-3 my-3 border-t border-border/30" />

        {/* ── Chats ── */}
        <div className="flex items-center gap-1.5 px-3 mb-1">
          <MessageSquare className="h-2.5 w-2.5 shrink-0 text-muted-foreground/50" />
          <span className="text-[9px] font-sans font-semibold uppercase tracking-widest text-muted-foreground/50">
            Chats
          </span>
        </div>

        {convsLoading ? (
          <div className="px-2 mx-1 space-y-1 py-1">
            {[0, 1].map(i => (
              <div key={i} className="flex items-center gap-2 py-1.5">
                <Skeleton className="h-3 w-3 rounded shrink-0" />
                <Skeleton className="h-3 flex-1 rounded" />
              </div>
            ))}
          </div>
        ) : recentConvs.length === 0 ? (
          <p className="px-3 py-1.5 text-[11px] font-sans text-muted-foreground/50 italic">
            No chats yet
          </p>
        ) : (
          recentConvs.map(conv => {
            const isActive = activeConvId === conv.id;
            return (
              <button
                key={conv.id}
                onClick={() => handleConvClick(conv.id)}
                className={cn(
                  "group flex items-start gap-2 px-2 mx-1 w-[calc(100%-8px)] rounded-md transition-colors text-left",
                  isMobile ? "py-2.5 min-h-[44px]" : "py-[6px]",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "hover:bg-accent/50 text-foreground/80"
                )}
              >
                <MessageSquare className={cn("h-3.5 w-3.5 shrink-0 mt-0.5", isActive ? "text-primary" : "text-primary/40")} />
                <div className="flex-1 min-w-0">
                  <p className={cn(
                    "truncate text-xs font-sans leading-snug",
                    isActive ? "text-primary font-medium" : "text-foreground/80"
                  )}>
                    {conv.title}
                  </p>
                  <p className="text-[10px] font-sans text-muted-foreground/50 mt-0.5">
                    {formatDistanceToNow(new Date(conv.createdAt), { addSuffix: true })}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* ── Usage footer ── */}
      <div className="shrink-0 border-t border-border/30 px-3 py-2.5">
        {usageLoading ? (
          <div className="space-y-1.5">
            <Skeleton className="h-2.5 w-24 rounded" />
            <Skeleton className="h-1.5 w-full rounded-full" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-sans text-muted-foreground/60">
                {usage?.questionCount ?? 0} questions this month
              </span>
              {(usage?.questionCount ?? 0) >= SOFT_QUESTION_CEILING * 0.8 && (
                <span className="text-[9px] font-sans text-amber-500/80">nearing limit</span>
              )}
            </div>
            <div className="h-1 w-full rounded-full bg-muted/40 overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  (usage?.questionCount ?? 0) >= SOFT_QUESTION_CEILING * 0.8
                    ? "bg-amber-400/60"
                    : "bg-primary/30"
                )}
                style={{
                  width: `${Math.min(100, ((usage?.questionCount ?? 0) / SOFT_QUESTION_CEILING) * 100)}%`,
                }}
              />
            </div>
          </>
        )}
      </div>
    </>
  );

  if (!isOpen) return null;

  if (isMobile) {
    return (
      <aside className="fixed inset-y-0 left-0 z-50 w-72 bg-card/95 backdrop-blur-md border-r border-border/40 flex flex-col shadow-2xl">
        {sidebarContent}
      </aside>
    );
  }

  return (
    <aside
      className={cn(
        "shrink-0 border-r border-border/40 bg-card/20 flex flex-col overflow-hidden transition-all duration-200 ease-in-out",
        isOpen ? "w-60" : "w-0"
      )}
    >
      {sidebarContent}
    </aside>
  );
}
