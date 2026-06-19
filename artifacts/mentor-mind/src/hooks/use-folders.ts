import { useContext, createContext } from "react";
import type { ReactNode } from "react";
import { createElement } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListFolders,
  getListFoldersQueryKey,
  createFolder as createFolderApi,
  renameFolder as renameFolderApi,
  deleteFolder as deleteFolderApi,
  researchFolder as researchFolderApi,
} from "@workspace/api-client-react";

export interface Folder {
  id: string;
  name: string;
  researchStatus: "idle" | "researching";
  createdAt: string;
}

interface FoldersContextValue {
  folders: Folder[];
  isLoading: boolean;
  addFolder: (name: string, context?: string, contextUrl?: string) => Promise<string>;
  renameFolder: (id: string, newName: string) => void;
  deleteFolder: (id: string) => void;
}

export const FoldersContext = createContext<FoldersContextValue | null>(null);

export function FoldersProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const anyResearching = (raw: { researchStatus?: string }[]) =>
    raw.some(f => f.researchStatus === "researching");

  const { data: raw = [], isLoading } = useListFolders({
    query: {
      queryKey: getListFoldersQueryKey(),
      refetchInterval: (query) => {
        const data = (query.state.data ?? []) as { researchStatus?: string }[];
        return anyResearching(data) ? 3000 : false;
      },
    },
  });

  const folders: Folder[] = raw.map(f => ({
    id: String(f.id),
    name: f.name,
    researchStatus: (f.researchStatus ?? "idle") as "idle" | "researching",
    createdAt: f.createdAt,
  }));

  const addFolder = async (name: string, context?: string, contextUrl?: string): Promise<string> => {
    const created = await createFolderApi({ name: name.trim() });
    await queryClient.invalidateQueries({ queryKey: getListFoldersQueryKey() });
    researchFolderApi(created.id, {
      name: name.trim(),
      ...(context ? { context } : {}),
      ...(contextUrl ? { contextUrl } : {}),
    }).catch(() => {});
    return String(created.id);
  };

  const renameFolder = (id: string, newName: string): void => {
    if (!newName.trim()) return;
    renameFolderApi(Number(id), { name: newName.trim() })
      .then(() => queryClient.invalidateQueries({ queryKey: getListFoldersQueryKey() }))
      .catch(() => {});
  };

  const deleteFolder = (id: string): void => {
    deleteFolderApi(Number(id))
      .then(() => queryClient.invalidateQueries({ queryKey: getListFoldersQueryKey() }))
      .catch(() => {});
  };

  return createElement(
    FoldersContext.Provider,
    { value: { folders, isLoading, addFolder, renameFolder, deleteFolder } },
    children
  );
}

export function useFolders(): FoldersContextValue {
  const ctx = useContext(FoldersContext);
  if (!ctx) throw new Error("useFolders must be used within FoldersProvider");
  return ctx;
}
