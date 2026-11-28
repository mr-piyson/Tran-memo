import { useMutation, useQuery } from "@tanstack/react-query";
import { useInvalidate } from "@/hooks/use-invalidate";
import { getStore, type EntityPatch, type NewEntity } from "@/lib/db/store";
import { queryKeys } from "@/lib/query-keys";

export function useEntities() {
  return useQuery({
    queryKey: queryKeys.entities,
    queryFn: async () => (await getStore()).listEntities(),
  });
}

export function useCreateEntity() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: NewEntity) => getStore().then((store) => store.createEntity(input)),
    onSuccess: invalidate,
  });
}

export function useUpdateEntity() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: EntityPatch }) =>
      getStore().then((store) => store.updateEntity(id, patch)),
    onSuccess: invalidate,
  });
}

export function useDeleteEntity() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: number) => getStore().then((store) => store.deleteEntity(id)),
    onSuccess: invalidate,
  });
}
