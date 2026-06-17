import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";
import {
  useListFolderAssignments,
  getListFolderAssignmentsQueryKey,
  bulkUpsertFolderAssignments,
} from "@workspace/api-client-react";

export function useDocumentCategories() {
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn } = useAuth();
  const queryKey = getListFolderAssignmentsQueryKey();
  const { data: assignments = [], isLoading } = useListFolderAssignments({
    query: { queryKey, enabled: isLoaded && !!isSignedIn },
  });

  const map: Record<number, string> = {};
  for (const a of assignments) {
    if (a.category != null) {
      map[a.documentId] = a.category;
    }
  }

  const saveCategory = async (docIds: number[], category: string): Promise<void> => {
    await bulkUpsertFolderAssignments({
      assignments: docIds.map((id) => ({ documentId: id, category })),
    });
    await queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
  };

  const getCategoryForDoc = (docId: number): string | undefined => map[docId];

  return { map, saveCategory, getCategoryForDoc, isLoading };
}
