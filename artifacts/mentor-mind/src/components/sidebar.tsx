import { useState, useRef, useEffect } from "react";
import { ChevronRight, ChevronDown, Folder, FolderOpen, Plus, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFolders, type Folder as FolderType } from "@/hooks/use-folders";
import { cn } from "@/lib/utils";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { getRootFolders, getChildFolders, addFolder, renameFolder, deleteFolder } = useFolders();
  const [addingRoot, setAddingRoot] = useState(false);
  const [newRootName, setNewRootName] = useState("");

  const handleAddRoot = () => {
    if (newRootName.trim()) addFolder(newRootName.trim(), null);
    setNewRootName("");
    setAddingRoot(false);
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
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={onClose}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto py-2 min-h-0">
            {getRootFolders().map(folder => (
              <FolderItem
                key={folder.id}
                folder={folder}
                level={0}
                getChildren={getChildFolders}
                onRename={renameFolder}
                onDelete={deleteFolder}
                onAddChild={(parentId, name) => addFolder(name, parentId)}
              />
            ))}

            <div className="px-2 mt-1">
              {addingRoot ? (
                <div className="flex items-center gap-1.5 px-2 py-1">
                  <Folder className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <input
                    autoFocus
                    value={newRootName}
                    onChange={e => setNewRootName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") handleAddRoot();
                      if (e.key === "Escape") { setAddingRoot(false); setNewRootName(""); }
                    }}
                    onBlur={handleAddRoot}
                    placeholder="Folder name…"
                    className="flex-1 bg-transparent border-b border-primary/60 text-xs font-sans outline-none text-foreground placeholder:text-muted-foreground/50 pb-0.5"
                  />
                </div>
              ) : (
                <button
                  onClick={() => setAddingRoot(true)}
                  className="flex items-center gap-1.5 px-2 py-1.5 w-full text-left rounded-md text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="text-xs font-sans">New folder</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}

interface FolderItemProps {
  folder: FolderType;
  level: number;
  getChildren: (id: string) => FolderType[];
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onAddChild: (parentId: string, name: string) => void;
}

function FolderItem({ folder, level, getChildren, onRename, onDelete, onAddChild }: FolderItemProps) {
  const [expanded, setExpanded] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(folder.name);
  const [addingChild, setAddingChild] = useState(false);
  const [childName, setChildName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const children = getChildren(folder.id);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const saveEdit = () => {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== folder.name) onRename(folder.id, trimmed);
    else setEditName(folder.name);
    setEditing(false);
  };

  const saveChild = () => {
    if (childName.trim()) {
      onAddChild(folder.id, childName.trim());
      setExpanded(true);
    }
    setChildName("");
    setAddingChild(false);
  };

  const pl = 8 + level * 14;

  return (
    <div>
      <div
        className="group flex items-center gap-1 py-[5px] mx-1 rounded-md hover:bg-accent/50 transition-colors cursor-default select-none"
        style={{ paddingLeft: pl, paddingRight: 4 }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <button
          className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
          onClick={() => setExpanded(e => !e)}
        >
          {expanded
            ? <ChevronDown className="h-3 w-3" />
            : <ChevronRight className="h-3 w-3" />}
        </button>

        {expanded
          ? <FolderOpen className="h-3.5 w-3.5 text-primary/60 shrink-0" />
          : <Folder className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0" />}

        {editing ? (
          <input
            ref={inputRef}
            value={editName}
            onChange={e => setEditName(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") saveEdit();
              if (e.key === "Escape") { setEditName(folder.name); setEditing(false); }
            }}
            onBlur={saveEdit}
            className="flex-1 min-w-0 bg-transparent border-b border-primary/60 text-xs font-sans outline-none text-foreground pb-0.5"
          />
        ) : (
          <span
            className="flex-1 min-w-0 truncate text-xs font-sans text-foreground/80"
            onDoubleClick={() => setEditing(true)}
          >
            {folder.name}
          </span>
        )}

        {hovered && !editing && (
          <div className="flex items-center gap-0.5 shrink-0 ml-auto">
            <button
              onClick={e => { e.stopPropagation(); setAddingChild(true); setExpanded(true); }}
              className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              title="Add subfolder"
            >
              <Plus className="h-3 w-3" />
            </button>
            <button
              onClick={e => { e.stopPropagation(); setEditing(true); }}
              className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              title="Rename"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <button
              onClick={e => { e.stopPropagation(); onDelete(folder.id); }}
              className="p-0.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
              title="Delete"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {expanded && (
        <div>
          {children.map(child => (
            <FolderItem
              key={child.id}
              folder={child}
              level={level + 1}
              getChildren={getChildren}
              onRename={onRename}
              onDelete={onDelete}
              onAddChild={onAddChild}
            />
          ))}

          {addingChild && (
            <div
              className="flex items-center gap-1.5 py-[5px] mx-1"
              style={{ paddingLeft: pl + 14 + 4, paddingRight: 4 }}
            >
              <Folder className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <input
                autoFocus
                value={childName}
                onChange={e => setChildName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") saveChild();
                  if (e.key === "Escape") { setAddingChild(false); setChildName(""); }
                }}
                onBlur={saveChild}
                placeholder="Subfolder name…"
                className="flex-1 bg-transparent border-b border-primary/60 text-xs font-sans outline-none text-foreground placeholder:text-muted-foreground/50 pb-0.5"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
