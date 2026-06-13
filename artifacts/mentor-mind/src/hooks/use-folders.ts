import { useState, useEffect, useContext, createContext } from "react";
import type { ReactNode } from "react";
import { createElement } from "react";

export interface Folder {
  id: string;
  name: string;
}

interface FoldersContextValue {
  folders: Folder[];
  addFolder: (name: string) => string;
  renameFolder: (id: string, newName: string) => void;
  deleteFolder: (id: string) => void;
}

export const FoldersContext = createContext<FoldersContextValue | null>(null);

const STORAGE_KEY = "mymarcus-folders-v6";
const LEGACY_KEYS = [
  "mymarcus-folders-v1",
  "mymarcus-folders-v2",
  "mymarcus-folders-v3",
  "mymarcus-folders-v4",
  "mymarcus-folders-v5",
];

// IDs that were hardcoded as demo defaults — never entered by the user.
// Stripped during migration so returning users don't see them.
const SEEDED_DEFAULT_IDS = new Set([
  "steve-jobs",
  "elon-musk",
  "gokul-rajaram",
  "vaibhav-domkundwar",
  "naval-ravikant",
]);

function parseValidFolders(raw: string | null): Folder[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const valid = parsed.filter(
      (f: unknown) =>
        f !== null &&
        typeof f === "object" &&
        "id" in (f as object) &&
        "name" in (f as object) &&
        typeof (f as Folder).id === "string" &&
        typeof (f as Folder).name === "string"
    ) as Folder[];
    return valid;
  } catch {
    return null;
  }
}

function loadFolders(): Folder[] {
  try {
    // Try current version first
    const current = parseValidFolders(localStorage.getItem(STORAGE_KEY));
    if (current !== null) {
      // v6 already written — clean up any leftover legacy keys and return
      LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
      return current;
    }

    // Migrate from the most recent legacy version that has data.
    // Strip the five hardcoded demo defaults; keep everything the user added.
    for (const legacyKey of [...LEGACY_KEYS].reverse()) {
      const legacy = parseValidFolders(localStorage.getItem(legacyKey));
      if (legacy !== null) {
        const migrated = legacy.filter(f => !SEEDED_DEFAULT_IDS.has(f.id));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
        return migrated;
      }
    }
  } catch {}

  // Brand-new user with no prior data — start empty
  return [];
}

export function FoldersProvider({ children }: { children: ReactNode }) {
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

  return createElement(
    FoldersContext.Provider,
    { value: { folders, addFolder, renameFolder, deleteFolder } },
    children
  );
}

export function useFolders(): FoldersContextValue {
  const ctx = useContext(FoldersContext);
  if (!ctx) throw new Error("useFolders must be used within FoldersProvider");
  return ctx;
}
