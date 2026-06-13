import { useState, useEffect } from "react";

export interface Folder {
  id: string;
  name: string;
}

const STORAGE_KEY = "mymarcus-folders-v5";
const LEGACY_KEYS = [
  "mymarcus-folders-v1",
  "mymarcus-folders-v2",
  "mymarcus-folders-v3",
  "mymarcus-folders-v4",
];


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
      // v5 already written — clean up any leftover legacy keys and return
      LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
      return current;
    }

    // Migrate from the most recent legacy version that has data.
    // Copy as-is — do not filter or transform the user's existing data.
    for (const legacyKey of [...LEGACY_KEYS].reverse()) {
      const legacy = parseValidFolders(localStorage.getItem(legacyKey));
      if (legacy !== null) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
        LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
        return legacy;
      }
    }
  } catch {}

  // Brand-new user with no prior data — start empty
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
