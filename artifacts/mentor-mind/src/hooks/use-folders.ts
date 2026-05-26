import { useState, useEffect } from "react";

export interface Folder {
  id: string;
  name: string;
}

const DEFAULT_FOLDERS: Folder[] = [
  { id: "steve-jobs", name: "Steve Jobs" },
  { id: "elon-musk", name: "Elon Musk" },
  { id: "gokul-rajaram", name: "Gokul Rajaram" },
  { id: "vaibhav-domkundwar", name: "Vaibhav Domkundwar" },
  { id: "naval-ravikant", name: "Naval Ravikant" },
];

const STORAGE_KEY = "mymarcus-folders-v4";
const OLD_KEYS = [
  "mymarcus-folders-v1",
  "mymarcus-folders-v2",
  "mymarcus-folders-v3",
];

const DEFAULT_IDS = new Set(DEFAULT_FOLDERS.map(f => f.id));

function loadFolders(): Folder[] {
  try {
    OLD_KEYS.forEach(key => localStorage.removeItem(key));
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const flat = parsed.filter(
          (f: unknown) =>
            f !== null &&
            typeof f === "object" &&
            "id" in (f as object) &&
            "name" in (f as object) &&
            typeof (f as Folder).name === "string"
        ) as Folder[];
        if (flat.some(f => DEFAULT_IDS.has(f.id))) return flat;
      }
    }
  } catch {}
  return DEFAULT_FOLDERS;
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
