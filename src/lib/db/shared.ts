import type { InvoiceLine, ReportFilter } from "@/lib/db/types";

export const isTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** One global sequence: max(existing suffix) + 1, formatted IN-00001. */
export function nextInvoiceCode(codes: Iterable<string>): string {
  let max = 0;
  for (const code of codes) {
    const suffix = /^IN-(\d+)$/.exec(code)?.[1];
    if (suffix) max = Math.max(max, Number(suffix));
  }
  return `IN-${String(max + 1).padStart(5, "0")}`;
}

export const encodeCursor = (line: InvoiceLine) => `${line.created_at}|${line.id}`;

export function decodeCursor(cursor: string): { createdAt: string; id: number } | null {
  const cut = cursor.lastIndexOf("|");
  if (cut < 1) return null;
  const id = Number(cursor.slice(cut + 1));
  return Number.isFinite(id) ? { createdAt: cursor.slice(0, cut), id } : null;
}

/** Report windows compare the date part of created_at, not the full timestamp. */
export function filterClause(
  filter: ReportFilter | undefined,
  column: string,
  firstParam = 1,
) {
  const parts: string[] = [];
  const values: string[] = [];
  if (filter?.from) {
    parts.push(`substr(${column}, 1, 10) >= $${firstParam + values.length}`);
    values.push(filter.from);
  }
  if (filter?.to) {
    parts.push(`substr(${column}, 1, 10) <= $${firstParam + values.length}`);
    values.push(filter.to);
  }
  return { sql: parts.length ? ` AND ${parts.join(" AND ")}` : "", values };
}

export function inWindow(iso: string, filter?: ReportFilter): boolean {
  const day = iso.slice(0, 10);
  return (!filter?.from || day >= filter.from) && (!filter?.to || day <= filter.to);
}

export const nowIso = () => new Date().toISOString();
export const today = () => new Date().toISOString().slice(0, 10);
