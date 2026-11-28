import { decodeCursor, encodeCursor, inWindow, nextInvoiceCode, nowIso, today } from "@/lib/db/shared";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type Category,
  type CategoryPatch,
  type CategoryTotal,
  type Entity,
  type EntityPatch,
  type EntityReport,
  type EntityTotal,
  type ExportedLine,
  type Invoice,
  type InvoiceLine,
  type InvoiceLinePage,
  type InvoiceSummary,
  type LedgerStore,
  type MonthlyTotal,
  type NewCategory,
  type NewEntity,
  type NewInvoice,
  type NewInvoiceLine,
  type ReportFilter,
} from "@/lib/db/types";

export const STORAGE_KEY = "ledger:v1";

interface BrowserData {
  entities: Entity[];
  invoices: Invoice[];
  lines: InvoiceLine[];
  categories: Category[];
  settings: AppSettings;
}

const emptyData = (): BrowserData => ({
  entities: [],
  invoices: [],
  lines: [],
  categories: [],
  settings: { ...DEFAULT_SETTINGS },
});

function read(): BrowserData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    const data = JSON.parse(raw) as Partial<BrowserData>;
    return {
      entities: data.entities ?? [],
      invoices: data.invoices ?? [],
      lines: data.lines ?? [],
      categories: data.categories ?? [],
      settings: { ...DEFAULT_SETTINGS, ...data.settings },
    };
  } catch {
    // Malformed preview data: start fresh rather than crash the app.
    return emptyData();
  }
}

function write(data: BrowserData) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

const nextId = (rows: { id: number }[]) => Math.max(0, ...rows.map((row) => row.id)) + 1;

function insertInvoice(data: BrowserData, entityId: number, label: string | null, issueDate: string) {
  const stamp = nowIso();
  const invoice: Invoice = {
    id: nextId(data.invoices),
    entity_id: entityId,
    code: nextInvoiceCode(data.invoices.map((item) => item.code)),
    label,
    issue_date: issueDate,
    created_at: stamp,
    updated_at: stamp,
  };
  data.invoices.push(invoice);
  return invoice;
}

function touch(data: BrowserData, invoiceId: number) {
  const stamp = nowIso();
  const invoice = data.invoices.find((item) => item.id === invoiceId);
  if (invoice) invoice.updated_at = stamp;
  const entity = data.entities.find((item) => item.id === invoice?.entity_id);
  if (entity) entity.updated_at = stamp;
}

function categoryTotals(
  data: BrowserData,
  filter?: ReportFilter,
  invoiceIds?: Set<number>,
): CategoryTotal[] {
  const totals = new Map<string, CategoryTotal>();
  for (const line of data.lines) {
    if (invoiceIds && !invoiceIds.has(line.invoice_id)) continue;
    if (!inWindow(line.created_at, filter)) continue;
    const key = line.category_id === null ? "other" : String(line.category_id);
    const name =
      line.category_id === null
        ? "Other"
        : (data.categories.find((item) => item.id === line.category_id)?.name ?? "Other");
    const total = totals.get(key) ?? { categoryId: line.category_id, name, total: 0, count: 0 };
    total.total += line.amount_minor;
    total.count += 1;
    totals.set(key, total);
  }
  return [...totals.values()].sort((a, b) => b.total - a.total);
}

export function createBrowserStore(): LedgerStore {
  return {
    listEntities: async () =>
      read()
        .entities.slice()
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id),

    createEntity: async ({
      name,
      kind = null,
      phone = "",
      email = "",
      emoji = "💬",
      note = "",
    }: NewEntity) => {
      const data = read();
      const stamp = nowIso();
      const entity: Entity = {
        id: nextId(data.entities),
        name,
        kind,
        phone,
        email,
        emoji,
        note,
        created_at: stamp,
        updated_at: stamp,
      };
      data.entities.push(entity);
      insertInvoice(data, entity.id, null, today());
      write(data);
      return entity;
    },

    updateEntity: async (id, patch: EntityPatch) => {
      const data = read();
      const entity = data.entities.find((item) => item.id === id);
      if (entity) {
        Object.assign(entity, patch);
        entity.updated_at = nowIso();
        write(data);
      }
    },

    deleteEntity: async (id) => {
      const data = read();
      const invoiceIds = new Set(
        data.invoices.filter((invoice) => invoice.entity_id === id).map((invoice) => invoice.id),
      );
      write({
        ...data,
        entities: data.entities.filter((entity) => entity.id !== id),
        invoices: data.invoices.filter((invoice) => invoice.entity_id !== id),
        lines: data.lines.filter((line) => !invoiceIds.has(line.invoice_id)),
      });
    },

    listInvoices: async (entityId) =>
      read()
        .invoices.filter((invoice) => invoice.entity_id === entityId)
        .sort((a, b) => a.id - b.id),

    createInvoice: async ({ entityId, label = null, issueDate }: NewInvoice) => {
      const data = read();
      const invoice = insertInvoice(data, entityId, label, issueDate ?? today());
      write(data);
      return invoice;
    },

    renameInvoice: async (id, label) => {
      const data = read();
      const invoice = data.invoices.find((item) => item.id === id);
      if (invoice) {
        invoice.label = label;
        invoice.updated_at = nowIso();
        write(data);
      }
    },

    deleteInvoice: async (id) => {
      const data = read();
      write({
        ...data,
        invoices: data.invoices.filter((invoice) => invoice.id !== id),
        lines: data.lines.filter((line) => line.invoice_id !== id),
      });
    },

    listInvoiceSummaries: async () => {
      const data = read();
      return data.invoices.map(
        (invoice): InvoiceSummary => {
          const lines = data.lines.filter((line) => line.invoice_id === invoice.id);
          return {
            invoiceId: invoice.id,
            entityId: invoice.entity_id,
            expense: lines.reduce((sum, line) => sum + line.amount_minor, 0),
            count: lines.length,
            lastCreatedAt: lines.reduce<string | null>(
              (latest, line) => (!latest || line.created_at > latest ? line.created_at : latest),
              null,
            ),
          };
        },
      );
    },

    listInvoiceLines: async (invoiceId) =>
      read()
        .lines.filter((line) => line.invoice_id === invoiceId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id),

    listInvoiceLinesPage: async (invoiceId, limit, cursor): Promise<InvoiceLinePage> => {
      const decoded = cursor ? decodeCursor(cursor) : null;
      const all = read()
        .lines.filter((line) => line.invoice_id === invoiceId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
      const start = decoded
        ? all.findIndex(
            (line) =>
              line.created_at < decoded.createdAt ||
              (line.created_at === decoded.createdAt && line.id < decoded.id),
          )
        : 0;
      const window = start < 0 ? [] : all.slice(start, start + limit + 1);
      const hasMore = window.length > limit;
      const lines = hasMore ? window.slice(0, limit) : window;
      const oldest = lines.at(-1);
      return {
        lines,
        nextCursor: hasMore && oldest ? encodeCursor(oldest) : null,
      };
    },

    addInvoiceLine: async ({ invoiceId, categoryId = null, description, amountMinor }: NewInvoiceLine) => {
      const data = read();
      data.lines.push({
        id: nextId(data.lines),
        invoice_id: invoiceId,
        category_id: categoryId,
        description,
        amount_minor: amountMinor,
        created_at: nowIso(),
      });
      touch(data, invoiceId);
      write(data);
    },

    updateInvoiceLine: async (id, patch) => {
      const data = read();
      const line = data.lines.find((item) => item.id === id);
      if (!line) return;
      if (patch.description !== undefined) line.description = patch.description;
      if (patch.amountMinor !== undefined) line.amount_minor = patch.amountMinor;
      if (patch.categoryId !== undefined) line.category_id = patch.categoryId;
      touch(data, line.invoice_id);
      write(data);
    },

    removeInvoiceLine: async (id) => {
      const data = read();
      write({ ...data, lines: data.lines.filter((line) => line.id !== id) });
    },

    listCategories: async () =>
      read()
        .categories.slice()
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),

    createCategory: async ({ name, color = "", emoji = "" }: NewCategory) => {
      const data = read();
      const stamp = nowIso();
      const category: Category = {
        id: nextId(data.categories),
        name,
        color,
        emoji,
        sort_order: data.categories.length + 1,
        archived: false,
        created_at: stamp,
        updated_at: stamp,
      };
      data.categories.push(category);
      write(data);
      return category;
    },

    updateCategory: async (id, patch: CategoryPatch) => {
      const data = read();
      const category = data.categories.find((item) => item.id === id);
      if (category) {
        Object.assign(category, patch);
        category.updated_at = nowIso();
        write(data);
      }
    },

    deleteCategory: async (id) => {
      const data = read();
      write({
        ...data,
        categories: data.categories.filter((category) => category.id !== id),
        lines: data.lines.map((line) =>
          line.category_id === id ? { ...line, category_id: null } : line,
        ),
      });
    },

    getSettings: async () => ({ ...read().settings }),

    updateSettings: async (patch) => {
      const data = read();
      data.settings = { ...data.settings, ...patch };
      write(data);
    },

    listCategoryTotals: async (filter) => categoryTotals(read(), filter),

    listMonthlyTotals: async () => {
      const data = read();
      const totals = new Map<string, MonthlyTotal>();
      for (const line of data.lines) {
        const month = line.created_at.slice(0, 7);
        const total = totals.get(month) ?? { month, total: 0, count: 0 };
        total.total += line.amount_minor;
        total.count += 1;
        totals.set(month, total);
      }
      return [...totals.values()].sort((a, b) => a.month.localeCompare(b.month));
    },

    listEntityTotals: async (filter) => {
      const data = read();
      return data.entities
        .map((entity): EntityTotal => {
          const invoiceIds = new Set(
            data.invoices
              .filter((invoice) => invoice.entity_id === entity.id)
              .map((invoice) => invoice.id),
          );
          const lines = data.lines.filter(
            (line) => invoiceIds.has(line.invoice_id) && inWindow(line.created_at, filter),
          );
          return {
            entityId: entity.id,
            name: entity.name,
            total: lines.reduce((sum, line) => sum + line.amount_minor, 0),
            count: lines.length,
          };
        })
        .filter((row) => row.count > 0)
        .sort((a, b) => b.total - a.total);
    },

    listEntityReport: async (entityId, filter): Promise<EntityReport> => {
      const data = read();
      const invoiceIds = new Set(
        data.invoices
          .filter((invoice) => invoice.entity_id === entityId)
          .map((invoice) => invoice.id),
      );
      const lines = data.lines.filter(
        (line) => invoiceIds.has(line.invoice_id) && inWindow(line.created_at, filter),
      );
      return {
        total: lines.reduce((sum, line) => sum + line.amount_minor, 0),
        count: lines.length,
        invoiceCount: invoiceIds.size,
        byCategory: categoryTotals(data, filter, invoiceIds),
      };
    },

    listEntityLines: async (entityId): Promise<ExportedLine[]> => {
      const data = read();
      const codeById = new Map(data.invoices.map((invoice) => [invoice.id, invoice.code]));
      return data.lines
        .filter((line) => {
          const invoice = data.invoices.find((item) => item.id === line.invoice_id);
          return invoice?.entity_id === entityId;
        })
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
        .map((line) => ({
          code: codeById.get(line.invoice_id) ?? "",
          description: line.description,
          category:
            line.category_id === null
              ? "Other"
              : (data.categories.find((item) => item.id === line.category_id)?.name ?? "Other"),
          amountMinor: line.amount_minor,
          created_at: line.created_at,
        }));
    },
  };
}
