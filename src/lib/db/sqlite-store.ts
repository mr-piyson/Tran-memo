import type Database from "@tauri-apps/plugin-sql";
import { decodeCursor, encodeCursor, filterClause, nextInvoiceCode, today } from "@/lib/db/shared";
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
  type LedgerStore,
  type MonthlyTotal,
  type ReportFilter,
} from "@/lib/db/types";

interface CategoryRow {
  id: number;
  name: string;
  color: string;
  emoji: string;
  sort_order: number;
  archived: number;
  created_at: string;
  updated_at: string;
}

const category = (row: CategoryRow): Category => ({ ...row, archived: Boolean(row.archived) });

function patchFields(
  patch: Record<string, unknown>,
  allowed: string[],
  now: string,
  values: unknown[],
): string {
  const fields: string[] = [];
  for (const key of allowed) {
    const value = patch[key];
    if (value === undefined) continue;
    fields.push(`${key} = $${values.length + 1}`);
    values.push(value);
  }
  fields.push(`updated_at = ${now}`);
  return fields.join(", ");
}

export async function createSqliteStore(db: Database): Promise<LedgerStore> {
  // WAL keeps writes responsive on mobile; not every platform allows it.
  try {
    await db.execute("PRAGMA journal_mode = WAL");
    await db.execute("PRAGMA synchronous = NORMAL");
  } catch {
    // The default journal is still correct.
  }

  const now = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

  const insertInvoice = async (entityId: number, label: string | null, issueDate: string) => {
    const rows = await db.select<{ code: string | null }[]>(
      "SELECT MAX(code) AS code FROM invoices",
    );
    const code = nextInvoiceCode(rows[0]?.code ? [rows[0].code] : []);
    const result = await db.execute(
      `INSERT INTO invoices (entity_id, code, label, issue_date, created_at, updated_at)
       VALUES ($1, $2, $3, $4, ${now}, ${now})`,
      [entityId, code, label, issueDate],
    );
    const invoice = (
      await db.select<Invoice[]>(
        `SELECT id, entity_id, code, label, issue_date, created_at, updated_at
         FROM invoices WHERE id = $1`,
        [Number(result.lastInsertId)],
      )
    ).at(0);
    if (!invoice) throw new Error(`Invoice ${result.lastInsertId} missing after insert`);
    return invoice;
  };

  const touch = async (invoiceId: number) => {
    await db.execute(`UPDATE invoices SET updated_at = ${now} WHERE id = $1`, [invoiceId]);
    await db.execute(
      `UPDATE entities SET updated_at = ${now}
       WHERE id = (SELECT entity_id FROM invoices WHERE id = $1)`,
      [invoiceId],
    );
  };

  const readSettings = async (): Promise<AppSettings> => {
    await db.execute("INSERT OR IGNORE INTO settings (id, date_format, direction) VALUES (1, $1, $2)", [
      DEFAULT_SETTINGS.dateFormat,
      DEFAULT_SETTINGS.direction,
    ]);
    const row = (
      await db.select<{ date_format: string; direction: string }[]>(
        "SELECT date_format, direction FROM settings WHERE id = 1",
      )
    ).at(0);
    return {
      dateFormat: (row?.date_format ?? DEFAULT_SETTINGS.dateFormat) as AppSettings["dateFormat"],
      direction: (row?.direction ?? DEFAULT_SETTINGS.direction) as AppSettings["direction"],
    };
  };

  return {
    listEntities: () =>
      db.select<Entity[]>(
        `SELECT id, name, kind, phone, email, emoji, note, created_at, updated_at
         FROM entities ORDER BY updated_at DESC, id DESC`,
      ),

    createEntity: async ({ name, kind = null, phone = "", email = "", emoji = "💬", note = "" }) => {
      const result = await db.execute(
        `INSERT INTO entities (name, kind, phone, email, emoji, note, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, ${now}, ${now})`,
        [name, kind, phone, email, emoji, note],
      );
      const id = Number(result.lastInsertId);
      await insertInvoice(id, null, today());
      const entity = (
        await db.select<Entity[]>(
          `SELECT id, name, kind, phone, email, emoji, note, created_at, updated_at
           FROM entities WHERE id = $1`,
          [id],
        )
      ).at(0);
      if (!entity) throw new Error(`Entity ${id} missing after insert`);
      return entity;
    },

    updateEntity: async (id, patch: EntityPatch) => {
      const values: unknown[] = [];
      const fields = patchFields(
        patch as Record<string, unknown>,
        ["name", "kind", "phone", "email", "emoji", "note"],
        now,
        values,
      );
      values.push(id);
      await db.execute(`UPDATE entities SET ${fields} WHERE id = $${values.length}`, values);
    },

    deleteEntity: async (id) => {
      await db.execute(
        `DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE entity_id = $1)`,
        [id],
      );
      await db.execute("DELETE FROM invoices WHERE entity_id = $1", [id]);
      await db.execute("DELETE FROM entities WHERE id = $1", [id]);
    },

    listInvoices: (entityId) =>
      db.select<Invoice[]>(
        `SELECT id, entity_id, code, label, issue_date, created_at, updated_at
         FROM invoices WHERE entity_id = $1 ORDER BY id ASC`,
        [entityId],
      ),

    createInvoice: ({ entityId, label = null, issueDate }) =>
      insertInvoice(entityId, label, issueDate ?? today()),

    renameInvoice: async (id, label) => {
      await db.execute(
        `UPDATE invoices SET label = $1, updated_at = ${now} WHERE id = $2`,
        [label, id],
      );
    },

    deleteInvoice: async (id) => {
      await db.execute("DELETE FROM invoice_lines WHERE invoice_id = $1", [id]);
      await db.execute("DELETE FROM invoices WHERE id = $1", [id]);
    },

    listInvoiceSummaries: async () => {
      const rows = await db.select<
        {
          invoice_id: number;
          entity_id: number;
          expense: number;
          count: number;
          last_created_at: string | null;
        }[]
      >(
        `SELECT i.id AS invoice_id, i.entity_id,
                COALESCE(SUM(l.amount_minor), 0) AS expense,
                COUNT(l.id) AS count,
                MAX(l.created_at) AS last_created_at
         FROM invoices i
         LEFT JOIN invoice_lines l ON l.invoice_id = i.id
         GROUP BY i.id, i.entity_id`,
      );
      return rows.map((row) => ({
        invoiceId: row.invoice_id,
        entityId: row.entity_id,
        expense: row.expense,
        count: row.count,
        lastCreatedAt: row.last_created_at,
      }));
    },

    listInvoiceLines: (invoiceId) =>
      db.select<InvoiceLine[]>(
        `SELECT id, invoice_id, category_id, description, amount_minor, created_at
         FROM invoice_lines WHERE invoice_id = $1
         ORDER BY created_at ASC, id ASC`,
        [invoiceId],
      ),

    listInvoiceLinesPage: async (invoiceId, limit, cursor) => {
      const decoded = cursor ? decodeCursor(cursor) : null;
      const params: unknown[] = [invoiceId];
      const olderThan = decoded
        ? "AND (created_at < $2 OR (created_at = $2 AND id < $3))"
        : "";
      if (decoded) params.push(decoded.createdAt, decoded.id);
      params.push(limit + 1);

      const rows = await db.select<InvoiceLine[]>(
        `SELECT id, invoice_id, category_id, description, amount_minor, created_at
         FROM invoice_lines
         WHERE invoice_id = $1 ${olderThan}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > limit;
      const lines = hasMore ? rows.slice(0, limit) : rows;
      const oldest = lines.at(-1);
      return {
        lines,
        nextCursor: hasMore && oldest ? encodeCursor(oldest) : null,
      };
    },

    addInvoiceLine: async ({ invoiceId, categoryId = null, description, amountMinor }) => {
      await db.execute(
        `INSERT INTO invoice_lines (invoice_id, category_id, description, amount_minor, created_at)
         VALUES ($1, $2, $3, $4, ${now})`,
        [invoiceId, categoryId, description, amountMinor],
      );
      await touch(invoiceId);
    },

    updateInvoiceLine: async (id, patch) => {
      const fields: string[] = [];
      const values: unknown[] = [];
      if (patch.description !== undefined) {
        fields.push(`description = $${values.length + 1}`);
        values.push(patch.description);
      }
      if (patch.amountMinor !== undefined) {
        fields.push(`amount_minor = $${values.length + 1}`);
        values.push(patch.amountMinor);
      }
      if (patch.categoryId !== undefined) {
        fields.push(`category_id = $${values.length + 1}`);
        values.push(patch.categoryId);
      }
      if (fields.length === 0) return;
      values.push(id);
      await db.execute(`UPDATE invoice_lines SET ${fields.join(", ")} WHERE id = $${values.length}`, values);
    },

    removeInvoiceLine: async (id) => {
      await db.execute("DELETE FROM invoice_lines WHERE id = $1", [id]);
    },

    listCategories: async () =>
      (await db.select<CategoryRow[]>(
        `SELECT id, name, color, emoji, sort_order, archived, created_at, updated_at
         FROM categories ORDER BY sort_order ASC, id ASC`,
      )).map(category),

    createCategory: async ({ name, color = "", emoji = "" }) => {
      const rows = await db.select<{ next_order: number }[]>(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM categories",
      );
      const result = await db.execute(
        `INSERT INTO categories (name, color, emoji, sort_order, archived, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 0, ${now}, ${now})`,
        [name, color, emoji, rows[0]?.next_order ?? 1],
      );
      const row = (
        await db.select<CategoryRow[]>(
          `SELECT id, name, color, emoji, sort_order, archived, created_at, updated_at
           FROM categories WHERE id = $1`,
          [Number(result.lastInsertId)],
        )
      ).at(0);
      if (!row) throw new Error(`Category ${result.lastInsertId} missing after insert`);
      return category(row);
    },

    updateCategory: async (id, patch: CategoryPatch) => {
      const values: unknown[] = [];
      const fields = patchFields(
        patch as Record<string, unknown>,
        ["name", "color", "emoji", "sort_order", "archived"],
        now,
        values,
      );
      values.push(id);
      await db.execute(`UPDATE categories SET ${fields} WHERE id = $${values.length}`, values);
    },

    deleteCategory: async (id) => {
      await db.execute("UPDATE invoice_lines SET category_id = NULL WHERE category_id = $1", [id]);
      await db.execute("DELETE FROM categories WHERE id = $1", [id]);
    },

    getSettings: readSettings,

    updateSettings: async (patch) => {
      await readSettings();
      const fields: string[] = [];
      const values: unknown[] = [];
      if (patch.dateFormat !== undefined) {
        fields.push(`date_format = $${values.length + 1}`);
        values.push(patch.dateFormat);
      }
      if (patch.direction !== undefined) {
        fields.push(`direction = $${values.length + 1}`);
        values.push(patch.direction);
      }
      if (fields.length === 0) return;
      await db.execute(`UPDATE settings SET ${fields.join(", ")} WHERE id = 1`, values);
    },

    listCategoryTotals: async (filter?: ReportFilter) => {
      const clause = filterClause(filter, "l.created_at");
      const rows = await db.select<
        { category_id: number | null; name: string; total: number; count: number }[]
      >(
        `SELECT l.category_id, COALESCE(c.name, 'Other') AS name,
                SUM(l.amount_minor) AS total, COUNT(l.id) AS count
         FROM invoice_lines l
         LEFT JOIN categories c ON c.id = l.category_id
         WHERE 1 = 1 ${clause.sql}
         GROUP BY l.category_id, name
         ORDER BY total DESC`,
        clause.values,
      );
      return rows.map(
        (row): CategoryTotal => ({
          categoryId: row.category_id,
          name: row.name,
          total: row.total,
          count: row.count,
        }),
      );
    },

    listMonthlyTotals: async () => {
      const rows = await db.select<{ month: string; total: number; count: number }[]>(
        `SELECT substr(created_at, 1, 7) AS month,
                SUM(amount_minor) AS total, COUNT(id) AS count
         FROM invoice_lines
         GROUP BY month ORDER BY month ASC`,
      );
      return rows.map((row): MonthlyTotal => row);
    },

    listEntityTotals: async (filter?: ReportFilter) => {
      const clause = filterClause(filter, "l.created_at");
      const rows = await db.select<
        { entity_id: number; name: string; total: number; count: number }[]
      >(
        `SELECT e.id AS entity_id, e.name, SUM(l.amount_minor) AS total, COUNT(l.id) AS count
         FROM invoice_lines l
         JOIN invoices i ON i.id = l.invoice_id
         JOIN entities e ON e.id = i.entity_id
         WHERE 1 = 1 ${clause.sql}
         GROUP BY e.id, e.name
         ORDER BY total DESC`,
        clause.values,
      );
      return rows.map(
        (row): EntityTotal => ({
          entityId: row.entity_id,
          name: row.name,
          total: row.total,
          count: row.count,
        }),
      );
    },

    listEntityReport: async (entityId, filter?: ReportFilter) => {
      // entity_id already occupies $1, so date params must start at $2.
      const clause = filterClause(filter, "l.created_at", 2);
      const totals = (
        await db.select<{ total: number; count: number; invoice_count: number }[]>(
          `SELECT COALESCE(SUM(l.amount_minor), 0) AS total,
                  COUNT(l.id) AS count,
                  COUNT(DISTINCT i.id) AS invoice_count
           FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
           WHERE i.entity_id = $1 ${clause.sql}`,
          [entityId, ...clause.values],
        )
      ).at(0);
      const rows = await db.select<
        { category_id: number | null; name: string; total: number; count: number }[]
      >(
        `SELECT l.category_id, COALESCE(c.name, 'Other') AS name,
                SUM(l.amount_minor) AS total, COUNT(l.id) AS count
         FROM invoice_lines l
         JOIN invoices i ON i.id = l.invoice_id
         LEFT JOIN categories c ON c.id = l.category_id
         WHERE i.entity_id = $1 ${clause.sql}
         GROUP BY l.category_id, name
         ORDER BY total DESC`,
        [entityId, ...clause.values],
      );
      return {
        total: totals?.total ?? 0,
        count: totals?.count ?? 0,
        invoiceCount: totals?.invoice_count ?? 0,
        byCategory: rows.map(
          (row): CategoryTotal => ({
            categoryId: row.category_id,
            name: row.name,
            total: row.total,
            count: row.count,
          }),
        ),
      } satisfies EntityReport;
    },

    listEntityLines: async (entityId) => {
      const rows = await db.select<
        {
          code: string;
          description: string;
          category: string;
          amount_minor: number;
          created_at: string;
        }[]
      >(
        `SELECT i.code, l.description, COALESCE(c.name, 'Other') AS category,
                l.amount_minor, l.created_at
         FROM invoice_lines l
         JOIN invoices i ON i.id = l.invoice_id
         LEFT JOIN categories c ON c.id = l.category_id
         WHERE i.entity_id = $1
         ORDER BY l.created_at ASC, l.id ASC`,
        [entityId],
      );
      return rows.map(
        (row): ExportedLine => ({
          code: row.code,
          description: row.description,
          category: row.category,
          amountMinor: row.amount_minor,
          created_at: row.created_at,
        }),
      );
    },
  };
}
