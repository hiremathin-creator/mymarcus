import { useState, useEffect } from "react";

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
}

const IDOLS = [
  { id: "steve-jobs", name: "Steve Jobs" },
  { id: "elon-musk", name: "Elon Musk" },
  { id: "jeff-bezos", name: "Jeff Bezos" },
  { id: "gokul-rajaram", name: "Gokul Rajaram" },
  { id: "naval-ravikant", name: "Naval Ravikant" },
];

const SUBCATEGORIES = [
  { suffix: "biographies", name: "Biographies" },
  { suffix: "youtube", name: "YouTube" },
  { suffix: "articles", name: "Articles" },
  { suffix: "podcasts", name: "Podcasts / Interviews" },
  { suffix: "others", name: "Others" },
];

const DEFAULT_FOLDERS: Folder[] = [
  ...IDOLS.map(idol => ({ id: idol.id, name: idol.name, parentId: null })),
  ...IDOLS.flatMap(idol =>
    SUBCATEGORIES.map(sub => ({
      id: `${idol.id}-${sub.suffix}`,
      name: sub.name,
      parentId: idol.id,
    }))
  ),
];

const STORAGE_KEY = "mymarcus-folders-v2";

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
