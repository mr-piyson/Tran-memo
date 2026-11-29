/** Single source of truth for cache keys and invalidation. */
export const queryKeys = {
  entities: ["entities"] as const,
  invoices: (entityId: number) => ["invoices", entityId] as const,
  invoiceSummaries: ["invoice-summaries"] as const,
  lines: (invoiceId: number) => ["invoice-lines", invoiceId] as const,
  categories: ["categories"] as const,
  trash: ["trash"] as const,
  authStatus: ["auth-status"] as const,
  accounts: ["accounts"] as const,
  account: (id: string) => ["accounts", id] as const,
  settings: ["settings"] as const,
  reports: {
    categories: (from?: string, to?: string) => ["reports", "categories", from ?? "", to ?? ""] as const,
    months: ["reports", "months"] as const,
    entities: (from?: string, to?: string) => ["reports", "entities", from ?? "", to ?? ""] as const,
    entity: (entityId: number) => ["reports", "entity", entityId] as const,
    entityLines: (entityId: number) => ["reports", "entity-lines", entityId] as const,
  },
} as const;
