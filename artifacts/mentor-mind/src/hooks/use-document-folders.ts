import { useQueryClient } from "@tanstack/react-query";
import {
  useListFolderAssignments,
  getListFolderAssignmentsQueryKey,
  bulkUpsertFolderAssignments,
  deleteFolderAssignmentsByFolder,
} from "@workspace/api-client-react";

export function useDocumentFolders() {
  const queryClient = useQueryClient();
  const queryKey = getListFolderAssignmentsQueryKey();
  const { data: assignments = [], isLoading } = useListFolderAssignments({
    query: { queryKey },
  });

  // A document can now belong to multiple folders (people).
  // map: documentId → array of folderIds
  const map: Record<number, string[]> = {};
  for (const a of assignments) {
    if (a.folderId != null) {
      const fid = String(a.folderId);
      if (!map[a.documentId]) map[a.documentId] = [];
      if (!map[a.documentId].includes(fid)) map[a.documentId].push(fid);
    }
  }

  const assignToFolder = async (documentIds: number[], folderId: string): Promise<void> => {
    await bulkUpsertFolderAssignments({
      assignments: documentIds.map((id) => ({ documentId: id, folderId: Number(folderId) })),
    });
    await queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
  };

  const getDocIdsForFolder = (folderId: string): Set<number> => {
    const ids = new Set<number>();
    for (const [id, fids] of Object.entries(map)) {
      if (fids.includes(folderId)) ids.add(Number(id));
    }
    return ids;
  };

  // Returns the first folder for a doc (backward compat for single-folder contexts).
  const getFolderForDoc = (documentId: number): string | undefined => map[documentId]?.[0];

  const removeFolderAssignments = async (folderId: string): Promise<void> => {
    await deleteFolderAssignmentsByFolder(Number(folderId));
    await queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
  };

  return { map, assignToFolder, getDocIdsForFolder, getFolderForDoc, removeFolderAssignments, isLoading };
}
