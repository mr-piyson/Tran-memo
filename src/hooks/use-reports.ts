import { useQuery } from "@tanstack/react-query";
import { getStore, type ReportFilter } from "@/lib/db/store";
import { queryKeys } from "@/lib/query-keys";

export function useCategoryTotals(filter?: ReportFilter) {
  return useQuery({
    queryKey: queryKeys.reports.categories(filter?.from, filter?.to),
    queryFn: async () => (await getStore()).listCategoryTotals(filter),
  });
}

export function useMonthlyTotals() {
  return useQuery({
    queryKey: queryKeys.reports.months,
    queryFn: async () => (await getStore()).listMonthlyTotals(),
  });
}

export function useEntityTotals(filter?: ReportFilter) {
  return useQuery({
    queryKey: queryKeys.reports.entities(filter?.from, filter?.to),
    queryFn: async () => (await getStore()).listEntityTotals(filter),
  });
}

export function useEntityReport(entityId: number | null) {
  return useQuery({
    queryKey: queryKeys.reports.entity(entityId ?? -1),
    queryFn: async () => {
      if (entityId === null) throw new Error("No entity selected");
      return (await getStore()).listEntityReport(entityId);
    },
    enabled: entityId !== null,
  });
}

export function useEntityLines(entityId: number | null) {
  return useQuery({
    queryKey: queryKeys.reports.entityLines(entityId ?? -1),
    queryFn: async () => {
      if (entityId === null) throw new Error("No entity selected");
      return (await getStore()).listEntityLines(entityId);
    },
    enabled: entityId !== null,
  });
}
