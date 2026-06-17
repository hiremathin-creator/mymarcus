import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";
import {
  useListFolderAssignments,
  getListFolderAssignmentsQueryKey,
  bulkUpsertFolderAssignments,
  deleteFolderAssignmentsByFolder,
} from "@workspace/api-client-react";

export function useDocumentFolders() {
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn } = useAuth();
  const queryKey = getListFolderAssignmentsQueryKey();
  const { data: assignments = [], isLoading } = useListFolderAssignments({
    query: { queryKey, enabled: isLoaded && !!isSignedIn },
  });

  const map: Record<number, string> = {};
  for (const a of assignments) {
    if (a.folderId != null) {
      map[a.documentId] = String(a.folderId);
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
    for (const [id, fid] of Object.entries(map)) {
      if (fid === folderId) ids.add(Number(id));
    }
    return ids;
  };

  const getFolderForDoc = (documentId: number): string | undefined => map[documentId];

  const removeFolderAssignments = async (folderId: string): Promise<void> => {
    await deleteFolderAssignmentsByFolder(Number(folderId));
    await queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
  };

  return { map, assignToFolder, getDocIdsForFolder, getFolderForDoc, removeFolderAssignments, isLoading };
}
