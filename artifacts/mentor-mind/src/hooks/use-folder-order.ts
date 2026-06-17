import { useState, useEffect, useCallback } from "react";

const STORAGE_KEY = "mymarcus:folder-order";

function loadOrder(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as string[];
  } catch {
    return [];
  }
}

function saveOrder(order: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
  } catch {
    // ignore
  }
}

export function useFolderOrder(folderIds: string[]): {
  orderedIds: string[];
  setOrder: (ids: string[]) => void;
} {
  const [savedOrder, setSavedOrder] = useState<string[]>(() => loadOrder());

  useEffect(() => {
    saveOrder(savedOrder);
  }, [savedOrder]);

  const setOrder = useCallback((ids: string[]) => {
    setSavedOrder(ids);
  }, []);

  const orderedIds = (() => {
    const saved = savedOrder.filter(id => folderIds.includes(id));
    const unseen = folderIds.filter(id => !saved.includes(id));
    return [...saved, ...unseen];
  })();

  return { orderedIds, setOrder };
}
