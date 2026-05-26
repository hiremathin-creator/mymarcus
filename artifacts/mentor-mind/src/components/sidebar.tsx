import { useState, useRef, useEffect } from "react";
import { useLocation, useSearch } from "wouter";
import { Globe, Youtube, FileText, X, Loader2, CheckCircle2, AlertCircle, Plus, Pencil, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useListDocuments, getListDocumentsQueryKey } from "@workspace/api-client-react";
import { useFolders } from "@/hooks/use-folders";
import { useDocumentFolders } from "@/hooks/use-document-folders";

const WORKSPACE_MENTOR_ID = 1;

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

function getSourceIcon(type: string) {
  switch (type) {
    case "url": return <Globe className="h-3.5 w-3.5 shrink-0" />;
    case "youtube": return <Youtube className="h-3.5 w-3.5 shrink-0" />;
    default: return <FileText className="h-3.5 w-3.5 shrink-0" />;
  }
}

function getStatusIcon(status: string) {
  switch (status) {
    case "processing": return <Loader2 className="h-3 w-3 animate-spin text-amber-500 shrink-0" />;
    case "ready": return <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />;
    case "failed": return <AlertCircle className="h-3 w-3 text-destructive shrink-0" />;
    default: return null;
  }
}

interface FolderRowProps {
  id: string;
  name: string;
  isActive: boolean;
  docCount: number;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onClick: () => void;
}

function FolderRow({ id, name, isActive, docCount, onRename, onDelete, onClick }: FolderRowProps) {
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

  return (
    <div
      className={cn(
        "group flex items-center gap-2 px-2 py-[6px] mx-1 rounded-md transition-colors cursor-pointer select-none",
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
          onDoubleClick={e => { e.stopPropagation(); setEditing(true); }}
        >
          {name}
        </span>
      )}

      {docCount > 0 && !hovered && !editing && (
        <span className={cn("text-[10px] font-sans shrink-0", isActive ? "text-primary/70" : "text-muted-foreground/50")}>
          {docCount}
        </span>
      )}

      {hovered && !editing && (
        <div className="flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
          <button
            onClick={() => setEditing(true)}
            className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            title="Rename"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            onClick={() => onDelete(id)}
            className="p-0.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
            title="Delete"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { folders, addFolder, renameFolder, deleteFolder } = useFolders();
  const { getDocIdsForFolder } = useDocumentFolders();
  const { data: documents, isLoading } = useListDocuments(WORKSPACE_MENTOR_ID, {
    query: { queryKey: getListDocumentsQueryKey(WORKSPACE_MENTOR_ID) }
  });
  const [, setLocation] = useLocation();
  const search = useSearch();
  const activeFolderId = new URLSearchParams(search).get("folder");

  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  const handleAdd = () => {
    if (newFolderName.trim()) addFolder(newFolderName.trim());
    setNewFolderName("");
    setAddingFolder(false);
  };

  const handleFolderClick = (id: string) => {
    if (activeFolderId === id) {
      setLocation("/");
    } else {
      setLocation(`/?folder=${encodeURIComponent(id)}`);
    }
  };

  return (
    <aside
      className={cn(
        "shrink-0 border-r border-border/40 bg-card/20 flex flex-col overflow-hidden transition-all duration-200 ease-in-out",
        isOpen ? "w-60" : "w-0"
      )}
    >
      {isOpen && (
        <>
          <div className="flex items-center justify-between px-3 h-10 border-b border-border/30 shrink-0">
            <span className="text-[10px] font-sans font-semibold uppercase tracking-widest text-muted-foreground">
              Library
            </span>
            <div className="flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                onClick={() => setAddingFolder(true)}
                title="Add folder"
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

          <div className="flex-1 overflow-y-auto min-h-0">
            {/* People Folders */}
            <div className="py-2">
              <p className="px-3 mb-1 text-[9px] font-sans font-semibold uppercase tracking-widest text-muted-foreground/50">
                People
              </p>

              {folders.map(folder => (
                <FolderRow
                  key={folder.id}
                  id={folder.id}
                  name={folder.name}
                  isActive={activeFolderId === folder.id}
                  docCount={getDocIdsForFolder(folder.id).size}
                  onRename={renameFolder}
                  onDelete={deleteFolder}
                  onClick={() => handleFolderClick(folder.id)}
                />
              ))}

              {addingFolder ? (
                <div className="flex items-center gap-2 px-2 py-[6px] mx-1">
                  <User className="h-3.5 w-3.5 text-primary/50 shrink-0" />
                  <input
                    autoFocus
                    value={newFolderName}
                    onChange={e => setNewFolderName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") handleAdd();
                      if (e.key === "Escape") { setAddingFolder(false); setNewFolderName(""); }
                    }}
                    onBlur={handleAdd}
                    placeholder="Name…"
                    className="flex-1 min-w-0 bg-transparent border-b border-primary/60 text-xs font-sans outline-none text-foreground placeholder:text-muted-foreground/50 pb-0.5"
                  />
                </div>
              ) : (
                <button
                  onClick={() => setAddingFolder(true)}
                  className="flex items-center gap-2 px-2 py-[6px] mx-1 w-[calc(100%-8px)] rounded-md text-muted-foreground/60 hover:text-muted-foreground hover:bg-accent/40 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-xs font-sans">Add person</span>
                </button>
              )}
            </div>

            {/* All Documents */}
            <div className="border-t border-border/30 py-2">
              <p className="px-3 mb-1 text-[9px] font-sans font-semibold uppercase tracking-widest text-muted-foreground/50">
                All Documents
              </p>
              {isLoading ? (
                <div className="px-3 space-y-2 py-2">
                  {[1, 2, 3].map(i => (
                    <div key={i} className="h-6 bg-accent/30 rounded-md animate-pulse" />
                  ))}
                </div>
              ) : !documents || documents.length === 0 ? (
                <p className="px-3 py-3 text-xs font-sans text-muted-foreground/50 leading-relaxed">
                  No documents yet.
                </p>
              ) : (
                <div className="px-1 space-y-0.5">
                  {documents.map(doc => (
                    <div
                      key={doc.id}
                      className="flex items-center gap-2 px-2 py-[6px] rounded-md hover:bg-accent/50 transition-colors"
                      title={doc.title}
                    >
                      <span className="text-muted-foreground/60">{getSourceIcon(doc.sourceType)}</span>
                      <span className="flex-1 min-w-0 text-xs font-sans text-foreground/80 truncate">{doc.title}</span>
                      {getStatusIcon(doc.status)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {documents && documents.length > 0 && (
            <div className="px-3 py-2 border-t border-border/30 shrink-0">
              <p className="text-[10px] font-sans text-muted-foreground/50">
                {documents.filter(d => d.status === "ready").length} of {documents.length} ready
              </p>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
