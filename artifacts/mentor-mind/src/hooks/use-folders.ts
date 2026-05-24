import { useState, useEffect } from "react";

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
}

const DEFAULT_FOLDERS: Folder[] = [
  { id: "biographies", name: "Biographies", parentId: null },
  { id: "youtube", name: "YouTube", parentId: null },
  { id: "articles", name: "Articles", parentId: null },
  { id: "podcasts", name: "Podcasts / Interviews", parentId: null },
  { id: "others", name: "Others", parentId: null },
];

const STORAGE_KEY = "mymarcus-folders-v1";

export function useFolders() {
  const [folders, setFolders] = useState<Folder[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_FOLDERS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(folders));
    } catch {}
  }, [folders]);

  const addFolder = (name: string, parentId: string | null = null): string => {
    const id = `folder-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setFolders(prev => [...prev, { id, name: name.trim(), parentId }]);
    return id;
  };

  const renameFolder = (id: string, newName: string) => {
    if (!newName.trim()) return;
    setFolders(prev => prev.map(f => f.id === id ? { ...f, name: newName.trim() } : f));
  };

  const deleteFolder = (id: string) => {
    const getAllDescendants = (folderId: string, all: Folder[]): string[] => {
      const children = all.filter(f => f.parentId === folderId);
      return [folderId, ...children.flatMap(c => getAllDescendants(c.id, all))];
    };
    const toDelete = new Set(getAllDescendants(id, folders));
    setFolders(prev => prev.filter(f => !toDelete.has(f.id)));
  };

  const getRootFolders = (): Folder[] => folders.filter(f => f.parentId === null);
  const getChildFolders = (parentId: string): Folder[] => folders.filter(f => f.parentId === parentId);

  return { folders, addFolder, renameFolder, deleteFolder, getRootFolders, getChildFolders };
}
