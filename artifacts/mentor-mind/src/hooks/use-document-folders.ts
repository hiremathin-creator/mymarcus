import { useState, useEffect } from "react";

const STORAGE_KEY = "mymarcus-doc-folders-v1";

type DocFolderMap = Record<number, string>;

function load(): DocFolderMap {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return JSON.parse(stored) as DocFolderMap;
  } catch {}
  return {};
}

export function useDocumentFolders() {
  const [map, setMap] = useState<DocFolderMap>(load);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch {}
  }, [map]);

  const assignToFolder = (documentIds: number[], folderId: string) => {
    setMap(prev => {
      const next = { ...prev };
      documentIds.forEach(id => { next[id] = folderId; });
      return next;
    });
  };

  const getDocIdsForFolder = (folderId: string): Set<number> => {
    const ids = new Set<number>();
    Object.entries(map).forEach(([id, fid]) => {
      if (fid === folderId) ids.add(Number(id));
    });
    return ids;
  };

  const getFolderForDoc = (documentId: number): string | undefined => map[documentId];

  const removeFolderAssignments = (folderId: string) => {
    setMap(prev => {
      const next: DocFolderMap = {};
      Object.entries(prev).forEach(([id, fid]) => {
        if (fid !== folderId) next[Number(id)] = fid;
      });
      return next;
    });
  };

  return { map, assignToFolder, getDocIdsForFolder, getFolderForDoc, removeFolderAssignments };
}
