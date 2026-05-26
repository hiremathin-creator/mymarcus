import { useState, useEffect } from "react";

const STORAGE_KEY = "mymarcus-doc-categories-v1";

type CategoryMap = Record<number, string>;

function load(): CategoryMap {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return JSON.parse(stored) as CategoryMap;
  } catch {}
  return {};
}

export function useDocumentCategories() {
  const [map, setMap] = useState<CategoryMap>(load);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch {}
  }, [map]);

  const saveCategory = (docIds: number[], category: string) => {
    setMap(prev => {
      const next = { ...prev };
      docIds.forEach(id => { next[id] = category; });
      return next;
    });
  };

  const getCategoryForDoc = (docId: number): string | undefined => map[docId];

  return { map, saveCategory, getCategoryForDoc };
}
