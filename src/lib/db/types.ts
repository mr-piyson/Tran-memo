/** Domain types. UI/local names are camelCase; persisted rows use snake_case. */

export type DateFormat = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD" | "DD MMM YYYY";
export type Direction = "ltr" | "rtl";

export interface AppSettings {
  dateFormat: DateFormat;
  direction: Direction;
}

export const DEFAULT_SETTINGS: AppSettings = {
  dateFormat: "DD/MM/YYYY",
  direction: "ltr",
};

/** A generic ledger party: customer, project, supplier — whatever the user needs. */
export interface Entity {
  id: number;
  name: string;
  kind: string | null;
  phone: string;
  email: string;
  emoji: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface NewEntity {
  name: string;
  kind?: string | null;
  phone?: string;
  email?: string;
  emoji?: string;
  note?: string;
}

export type EntityPatch = Partial<
  Pick<Entity, "name" | "kind" | "phone" | "email" | "emoji" | "note">
>;

/** The IN-00001 thread that holds invoice lines. */
export interface Invoice {
  id: number;
  entity_id: number;
  code: string;
  label: string | null;
  issue_date: string;
  created_at: string;
  updated_at: string;
}

export interface NewInvoice {
  entityId: number;
  label?: string | null;
  issueDate?: string;
}

export interface InvoiceLine {
  id: number;
  invoice_id: number;
  /** null means "Other" — the default, virtual category. */
  category_id: number | null;
  description: string;
  /** BHD fils: 1 BD = 1000 minor units. */
  amount_minor: number;
  created_at: string;
}

export interface NewInvoiceLine {
  invoiceId: number;
  categoryId?: number | null;
  description: string;
  amountMinor: number;
}

export interface InvoiceLinePatch {
  description?: string;
  amountMinor?: number;
  categoryId?: number | null;
}

/** One page of lines, newest first; nextCursor is null at the oldest page. */
export interface InvoiceLinePage {
  lines: InvoiceLine[];
  nextCursor: string | null;
}

export interface Category {
  id: number;
  name: string;
  /** Empty means no colour chosen; consumers fall back to a neutral tone. */
  color: string;
  /** Empty means no emoji chosen. */
  emoji: string;
  sort_order: number;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface NewCategory {
  name: string;
  color?: string;
  emoji?: string;
}

export type CategoryPatch = Partial<
  Pick<Category, "name" | "color" | "emoji" | "sort_order" | "archived">
>;

/** Aggregates computed in SQL so the UI never scans raw lines. */
export interface InvoiceSummary {
  invoiceId: number;
  entityId: number;
  expense: number;
  count: number;
  lastCreatedAt: string | null;
}

export interface CategoryTotal {
  categoryId: number | null;
  name: string;
  total: number;
  count: number;
}

export interface MonthlyTotal {
  month: string;
  total: number;
  count: number;
}

export interface EntityTotal {
  entityId: number;
  name: string;
  total: number;
  count: number;
}

export interface EntityReport {
  total: number;
  count: number;
  invoiceCount: number;
  byCategory: CategoryTotal[];
}

export interface ExportedLine {
  code: string;
  description: string;
  category: string;
  amountMinor: number;
  created_at: string;
}

/** Optional inclusive date window (YYYY-MM-DD strings) for report queries. */
export interface ReportFilter {
  from?: string;
  to?: string;
}

export interface LedgerStore {
  listEntities(): Promise<Entity[]>;
  createEntity(input: NewEntity): Promise<Entity>;
  updateEntity(id: number, patch: EntityPatch): Promise<void>;
  deleteEntity(id: number): Promise<void>;

  listInvoices(entityId: number): Promise<Invoice[]>;
  createInvoice(input: NewInvoice): Promise<Invoice>;
  renameInvoice(id: number, label: string): Promise<void>;
  deleteInvoice(id: number): Promise<void>;

  listInvoiceSummaries(): Promise<InvoiceSummary[]>;
  listInvoiceLines(invoiceId: number): Promise<InvoiceLine[]>;
  listInvoiceLinesPage(
    invoiceId: number,
    limit: number,
    cursor?: string,
  ): Promise<InvoiceLinePage>;
  addInvoiceLine(input: NewInvoiceLine): Promise<void>;
  updateInvoiceLine(id: number, patch: InvoiceLinePatch): Promise<void>;
  removeInvoiceLine(id: number): Promise<void>;

  listCategories(): Promise<Category[]>;
  createCategory(input: NewCategory): Promise<Category>;
  updateCategory(id: number, patch: CategoryPatch): Promise<void>;
  deleteCategory(id: number): Promise<void>;

  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;

  listCategoryTotals(filter?: ReportFilter): Promise<CategoryTotal[]>;
  listMonthlyTotals(): Promise<MonthlyTotal[]>;
  listEntityTotals(filter?: ReportFilter): Promise<EntityTotal[]>;
  listEntityReport(entityId: number, filter?: ReportFilter): Promise<EntityReport>;
  listEntityLines(entityId: number): Promise<ExportedLine[]>;
}
