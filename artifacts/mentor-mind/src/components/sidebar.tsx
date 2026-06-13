import { useState, useRef, useEffect } from "react";
import { useLocation, useSearch } from "wouter";
import { X, Plus, Pencil, Trash2, User, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useFolders } from "@/hooks/use-folders";
import { useDocumentFolders } from "@/hooks/use-document-folders";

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

  // On mobile always show actions; on desktop show on hover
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

export function Sidebar({ isOpen, isMobile, onClose }: SidebarProps) {
  const { folders, addFolder, renameFolder, deleteFolder } = useFolders();
  const { getDocIdsForFolder } = useDocumentFolders();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const activeFolderId = params.get("folder");
  const isInPeopleHub = params.get("view") === "people" || activeFolderId !== null;

  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  const handleAdd = () => {
    if (newFolderName.trim()) addFolder(newFolderName.trim());
    setNewFolderName("");
    setAddingFolder(false);
  };

  const handleFolderClick = (id: string) => {
    setLocation(`/?view=people&folder=${encodeURIComponent(id)}`);
    if (isMobile) onClose();
  };

  const handlePeopleClick = () => {
    setLocation("/?view=people");
    if (isMobile) onClose();
  };

  const sidebarContent = (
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

        {folders.length === 0 && !addingFolder && (
          <p className="px-3 py-1.5 text-[11px] font-sans text-muted-foreground/50 italic">
            No people yet — add one below
          </p>
        )}

        {folders.map(folder => (
          <FolderRow
            key={folder.id}
            id={folder.id}
            name={folder.name}
            isActive={activeFolderId === folder.id}
            docCount={getDocIdsForFolder(folder.id).size}
            isMobile={isMobile}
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
            className={cn(
              "flex items-center gap-2 px-2 mx-1 w-[calc(100%-8px)] rounded-md text-muted-foreground/60 hover:text-muted-foreground hover:bg-accent/40 transition-colors",
              isMobile ? "py-2.5 min-h-[44px]" : "py-[6px]"
            )}
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="text-xs font-sans">Add person</span>
          </button>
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
