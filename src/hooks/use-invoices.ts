import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useInvalidate } from "@/hooks/use-invalidate";
import {
  getStore,
  type InvoiceLine,
  type InvoiceLinePage,
  type InvoiceLinePatch,
  type NewInvoiceLine,
} from "@/lib/db/store";
import { queryKeys } from "@/lib/query-keys";

export const LINE_PAGE_SIZE = 100;

export function useInvoices(entityId: number | null) {
  return useQuery({
    queryKey: queryKeys.invoices(entityId ?? -1),
    queryFn: async () => {
      if (entityId === null) throw new Error("No entity selected");
      return (await getStore()).listInvoices(entityId);
    },
    enabled: entityId !== null,
  });
}

export function useInvoiceSummaries() {
  return useQuery({
    queryKey: queryKeys.invoiceSummaries,
    queryFn: async () => (await getStore()).listInvoiceSummaries(),
  });
}

/** Newest-first pages; the UI reverses them into chat order. */
export function useInvoiceLines(invoiceId: number | null) {
  return useInfiniteQuery({
    queryKey: queryKeys.lines(invoiceId ?? -1),
    queryFn: async ({ pageParam }) => {
      if (invoiceId === null) throw new Error("No invoice selected");
      return (await getStore()).listInvoiceLinesPage(invoiceId, LINE_PAGE_SIZE, pageParam);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: invoiceId !== null,
  });
}

export function useCreateInvoice(entityId: number) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (label: string | null) =>
      getStore().then((store) => store.createInvoice({ entityId, label })),
    onSuccess: invalidate,
  });
}

export function useRenameInvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, label }: { id: number; label: string }) =>
      getStore().then((store) => store.renameInvoice(id, label)),
    onSuccess: invalidate,
  });
}

export function useDeleteInvoice(invoiceId: number) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => getStore().then((store) => store.deleteInvoice(invoiceId)),
    onSuccess: invalidate,
  });
}

export function useAddInvoiceLine(invoiceId: number) {
  const client = useQueryClient();
  const invalidate = useInvalidate();
  const key = queryKeys.lines(invoiceId);

  return useMutation({
    mutationFn: async (input: Omit<NewInvoiceLine, "invoiceId">) => {
      const store = await getStore();
      await store.addInvoiceLine({ invoiceId, ...input });
    },
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<InfiniteData<InvoiceLinePage>>(key);
      const optimistic: InvoiceLine = {
        id: -Date.now(),
        invoice_id: invoiceId,
        category_id: input.categoryId ?? null,
        description: input.description,
        amount_minor: input.amountMinor,
        created_at: new Date().toISOString(),
      };
      client.setQueryData<InfiniteData<InvoiceLinePage>>(key, (old) => {
        if (!old || old.pages.length === 0) return old;
        const [first, ...rest] = old.pages;
        if (!first) return old;
        return {
          ...old,
          pages: [{ ...first, lines: [optimistic, ...first.lines] }, ...rest],
        };
      });
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSettled: invalidate,
  });
}

function lineRowPatch(patch: InvoiceLinePatch): Partial<InvoiceLine> {
  return {
    ...(patch.description !== undefined ? { description: patch.description } : {}),
    ...(patch.amountMinor !== undefined ? { amount_minor: patch.amountMinor } : {}),
    ...(patch.categoryId !== undefined ? { category_id: patch.categoryId } : {}),
  };
}

export function useUpdateInvoiceLine(invoiceId: number) {
  const client = useQueryClient();
  const invalidate = useInvalidate();
  const key = queryKeys.lines(invoiceId);

  return useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: InvoiceLinePatch }) => {
      const store = await getStore();
      await store.updateInvoiceLine(id, patch);
    },
    onMutate: async ({ id, patch }) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<InfiniteData<InvoiceLinePage>>(key);
      client.setQueryData<InfiniteData<InvoiceLinePage>>(key, (old) =>
        old
          ? {
              ...old,
              pages: old.pages.map((page) => ({
                ...page,
                lines: page.lines.map((line) =>
                  line.id === id ? { ...line, ...lineRowPatch(patch) } : line,
                ),
              })),
            }
          : old,
      );
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSettled: invalidate,
  });
}

export function useRemoveInvoiceLine(invoiceId: number) {
  const client = useQueryClient();
  const invalidate = useInvalidate();
  const key = queryKeys.lines(invoiceId);

  return useMutation({
    mutationFn: async (id: number) => {
      const store = await getStore();
      await store.removeInvoiceLine(id);
    },
    onMutate: async (id) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<InfiniteData<InvoiceLinePage>>(key);
      client.setQueryData<InfiniteData<InvoiceLinePage>>(key, (old) =>
        old
          ? {
              ...old,
              pages: old.pages.map((page) => ({
                ...page,
                lines: page.lines.filter((line) => line.id !== id),
              })),
            }
          : old,
      );
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSettled: invalidate,
  });
}
