import { useState, useEffect } from "react";

export interface Folder {
  id: string;
  name: string;
}

const STORAGE_KEY = "mymarcus-folders-v5";
const OLD_KEYS = [
  "mymarcus-folders-v1",
  "mymarcus-folders-v2",
  "mymarcus-folders-v3",
  "mymarcus-folders-v4",
];

function loadFolders(): Folder[] {
  try {
    OLD_KEYS.forEach(key => localStorage.removeItem(key));
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (f: unknown) =>
            f !== null &&
            typeof f === "object" &&
            "id" in (f as object) &&
            "name" in (f as object) &&
            typeof (f as Folder).name === "string"
        ) as Folder[];
      }
    }
  } catch {}
  return [];
}

export function useFolders() {
  const [folders, setFolders] = useState<Folder[]>(loadFolders);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(folders));
    } catch {}
  }, [folders]);

  const addFolder = (name: string): string => {
    const id = `folder-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setFolders(prev => [...prev, { id, name: name.trim() }]);
    return id;
  };

  const renameFolder = (id: string, newName: string) => {
    if (!newName.trim()) return;
    setFolders(prev => prev.map(f => f.id === id ? { ...f, name: newName.trim() } : f));
  };

  const deleteFolder = (id: string) => {
    setFolders(prev => prev.filter(f => f.id !== id));
  };

  return { folders, addFolder, renameFolder, deleteFolder };
}
