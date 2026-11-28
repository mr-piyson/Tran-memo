import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getStore, type AppSettings } from "@/lib/db/store";
import { queryKeys } from "@/lib/query-keys";

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (await getStore()).getSettings(),
    staleTime: Infinity,
  });
}

export function useUpdateSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<AppSettings>) =>
      getStore().then((store) => store.updateSettings(patch)),
    onMutate: async (patch) => {
      await client.cancelQueries({ queryKey: queryKeys.settings });
      const previous = client.getQueryData<AppSettings>(queryKeys.settings);
      client.setQueryData<AppSettings>(queryKeys.settings, (old) => ({
        dateFormat: old?.dateFormat ?? "DD/MM/YYYY",
        direction: old?.direction ?? "ltr",
        ...patch,
      }));
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) client.setQueryData(queryKeys.settings, context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.settings }),
  });
}
