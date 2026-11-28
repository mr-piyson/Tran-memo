import { useMutation, useQuery } from "@tanstack/react-query";
import { useInvalidate } from "@/hooks/use-invalidate";
import { getStore, isSyncStore, type TrashedRow } from "@/lib/db/store";
import { queryKeys } from "@/lib/query-keys";

/** Tombstones live in SQLite only; the browser preview has no trash. */
export function useTrash() {
  return useQuery({
    queryKey: queryKeys.trash,
    queryFn: async () => {
      const store = await getStore();
      return isSyncStore(store) ? await store.listTrashed() : [];
    },
  });
}

/** Each array is one deletion group, so related parents and children restore together. */
export function useRestoreTrash() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (groups: TrashedRow[][]) => {
      const store = await getStore();
      if (!isSyncStore(store)) throw new Error("Trash is not available in the browser preview.");
      for (const rows of groups) {
        const groupId = rows.find((row) => row.deletedGroupId)?.deletedGroupId;
        if (groupId) {
          await store.restoreDeletedGroup(groupId);
          continue;
        }
        // Remote tombstones can arrive without a local deletion group.
        for (const row of rows) {
          await store.restoreTrashedRow(row.entityType, row.publicId);
        }
      }
    },
    onSuccess: invalidate,
  });
}
