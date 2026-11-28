import type Database from "@tauri-apps/plugin-sql";
import { decodeCursor, encodeCursor, filterClause, nextInvoiceCode, nowIso, today } from "@/lib/db/shared";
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
  type MonthlyTotal,
  type ReportFilter,
} from "@/lib/db/types";
import { compareVersions, createHlcClock } from "@/lib/sync/hlc";
import {
  SYNC_ENTITY_TYPES,
  type SyncChange,
  type SyncEntityType,
  type SyncOperation,
} from "@/lib/sync/protocol";
import type { OutboxRow, SyncEvent, SyncState, SyncStore, TrashedRow } from "@/lib/sync/types";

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

interface SyncStateRow {
  device_id: string;
  user_id: string | null;
  server_url: string;
  last_pull_seq: number;
  last_push_at: string | null;
  last_pull_at: string | null;
  status: SyncState["status"];
  blocked_reason: string | null;
  api_version: number | null;
}

interface OutboxRowDb {
  id: string;
  entity_type: SyncEntityType;
  record_public_id: string;
  operation: SyncOperation;
  payload: string;
  hlc: string;
  device_id: string;
  created_at: string;
  attempts: number;
  last_error: string | null;
}

interface SyncEventRow {
  id: number;
  server_seq: number;
  entity_type: SyncEntityType;
  record_public_id: string;
  operation: SyncOperation;
  summary: string;
  payload: string;
  received_at: string;
  seen_at: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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

function json(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function createSqliteStore(db: Database): Promise<SyncStore> {
  // WAL keeps writes responsive on mobile; not every platform allows it.
  try {
    await db.execute("PRAGMA journal_mode = WAL");
    await db.execute("PRAGMA synchronous = NORMAL");
  } catch {
    // The default journal is still correct.
  }

  const now = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

  async function loadSyncState(): Promise<SyncStateRow> {
    await db.execute("INSERT OR IGNORE INTO sync_state (id, device_id) VALUES (1, $1)", [
      crypto.randomUUID(),
    ]);
    const rows = await db.select<SyncStateRow[]>(
      "SELECT device_id, user_id, server_url, last_pull_seq, last_push_at, last_pull_at, status, blocked_reason, api_version FROM sync_state WHERE id = 1",
    );
    const row = rows[0];
    if (!row) throw new Error("sync_state missing after initialising");
    if (!UUID.test(row.device_id)) {
      await db.execute("UPDATE sync_state SET device_id = $1 WHERE id = 1", [crypto.randomUUID()]);
      return loadSyncState();
    }
    return row;
  }

  const initialState = await loadSyncState();
  const deviceId = initialState.device_id;
  const clock = createHlcClock(deviceId);

  // v8 added nullable metadata columns; give legacy rows stable identities.
  for (const table of SYNC_ENTITY_TYPES) {
    const rows = await db.select<{ id: number; updated_at: string }[]>(
      `SELECT id, updated_at FROM ${table} WHERE public_id IS NULL OR public_id = ''`,
    );
    for (const row of rows) {
      await db.execute(
        `UPDATE ${table} SET public_id = $1, hlc = $2 || '|0000|' || $3, device_id = $3 WHERE id = $4`,
        [crypto.randomUUID(), row.updated_at || nowIso(), deviceId, row.id],
      );
    }
  }

  const latest = (
    await db.select<{ hlc: string }[]>(
      `SELECT hlc FROM entities UNION ALL SELECT hlc FROM invoices UNION ALL
       SELECT hlc FROM categories UNION ALL SELECT hlc FROM invoice_lines
       ORDER BY hlc DESC LIMIT 1`,
    )
  ).at(0);
  if (latest?.hlc) clock.observe(latest.hlc);

  async function publicIdOf(table: SyncEntityType, id: number): Promise<string | null> {
    const rows = await db.select<{ public_id: string }[]>(
      `SELECT public_id FROM ${table} WHERE id = $1`,
      [id],
    );
    return rows[0]?.public_id ?? null;
  }

  async function localIdOf(table: SyncEntityType, publicId: unknown): Promise<number | null> {
    if (typeof publicId !== "string") return null;
    const rows = await db.select<{ id: number }[]>(
      `SELECT id FROM ${table} WHERE public_id = $1`,
      [publicId],
    );
    return rows[0]?.id ?? null;
  }

  async function snapshot(table: SyncEntityType, id: number): Promise<Record<string, unknown>> {
    if (table === "entities") {
      const row = (
        await db.select<
          {
            public_id: string;
            name: string;
            kind: string | null;
            phone: string;
            email: string;
            emoji: string;
            note: string;
            created_at: string;
            updated_at: string;
            deleted_at: string | null;
            deleted_group_id: string | null;
            revision: number;
          }[]
        >(
          `SELECT public_id, name, kind, phone, email, emoji, note, created_at, updated_at,
                  deleted_at, deleted_group_id, revision FROM entities WHERE id = $1`,
          [id],
        )
      ).at(0);
      if (!row) return {};
      return {
        publicId: row.public_id,
        name: row.name,
        kind: row.kind,
        phone: row.phone,
        email: row.email,
        emoji: row.emoji,
        note: row.note,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        deletedGroupId: row.deleted_group_id,
        revision: row.revision,
      };
    }

    if (table === "categories") {
      const row = (
        await db.select<
          {
            public_id: string;
            name: string;
            color: string;
            emoji: string;
            sort_order: number;
            archived: number;
            created_at: string;
            updated_at: string;
            deleted_at: string | null;
            deleted_group_id: string | null;
            revision: number;
          }[]
        >(
          `SELECT public_id, name, color, emoji, sort_order, archived, created_at, updated_at,
                  deleted_at, deleted_group_id, revision FROM categories WHERE id = $1`,
          [id],
        )
      ).at(0);
      if (!row) return {};
      return {
        publicId: row.public_id,
        name: row.name,
        color: row.color,
        emoji: row.emoji,
        sortOrder: row.sort_order,
        archived: Boolean(row.archived),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        deletedGroupId: row.deleted_group_id,
        revision: row.revision,
      };
    }

    if (table === "invoices") {
      const row = (
        await db.select<
          {
            public_id: string;
            entity_public_id: string;
            code: string;
            label: string | null;
            issue_date: string;
            created_at: string;
            updated_at: string;
            deleted_at: string | null;
            deleted_group_id: string | null;
            revision: number;
          }[]
        >(
          `SELECT i.public_id, e.public_id AS entity_public_id, i.code, i.label, i.issue_date,
                  i.created_at, i.updated_at, i.deleted_at, i.deleted_group_id, i.revision
           FROM invoices i JOIN entities e ON e.id = i.entity_id WHERE i.id = $1`,
          [id],
        )
      ).at(0);
      if (!row) return {};
      return {
        publicId: row.public_id,
        entityPublicId: row.entity_public_id,
        code: row.code,
        label: row.label,
        issueDate: row.issue_date,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        deletedGroupId: row.deleted_group_id,
        revision: row.revision,
      };
    }

    const row = (
      await db.select<
        {
          public_id: string;
          invoice_public_id: string;
          category_public_id: string | null;
          description: string;
          amount_minor: number;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
          deleted_group_id: string | null;
          revision: number;
        }[]
      >(
        `SELECT l.public_id, i.public_id AS invoice_public_id, c.public_id AS category_public_id,
                l.description, l.amount_minor, l.created_at, l.updated_at, l.deleted_at,
                l.deleted_group_id, l.revision
         FROM invoice_lines l
         JOIN invoices i ON i.id = l.invoice_id
         LEFT JOIN categories c ON c.id = l.category_id
         WHERE l.id = $1`,
        [id],
      )
    ).at(0);
    if (!row) return {};
    return {
      publicId: row.public_id,
      invoicePublicId: row.invoice_public_id,
      categoryPublicId: row.category_public_id,
      description: row.description,
      amountMinor: row.amount_minor,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      deletedGroupId: row.deleted_group_id,
      revision: row.revision,
    };
  }

  async function enqueue(
    table: SyncEntityType,
    id: number,
    operation: SyncOperation,
    hlc: string,
    payload?: Record<string, unknown>,
  ) {
    const publicId = await publicIdOf(table, id);
    if (!publicId) return;
    const body = payload ?? (await snapshot(table, id));
    await db.execute(
      `INSERT INTO outbox (id, entity_type, record_public_id, operation, payload, hlc,
                           device_id, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, ${now})`,
      [
        crypto.randomUUID(),
        table,
        publicId,
        operation,
        JSON.stringify(body),
        hlc,
        deviceId,
      ],
    );
  }

  /** Marks a local row as synced-worthy and queues its snapshot for push. */
  async function markMutation(
    table: SyncEntityType,
    id: number,
    operation: SyncOperation,
    hlc: string,
    deletedGroupId: string | null = null,
  ) {
    const stamp = nowIso();
    await db.execute(
      `UPDATE ${table} SET hlc = $1, device_id = $2, revision = revision + 1,
                          updated_at = ${now}, deleted_at = $3, deleted_group_id = $4
       WHERE id = $5`,
      [
        hlc,
        deviceId,
        operation === "delete" ? stamp : null,
        operation === "delete" ? deletedGroupId : null,
        id,
      ],
    );
    await enqueue(table, id, operation, hlc);
  }

  const insertInvoice = async (entityId: number, label: string | null, issueDate: string) => {
    const rows = await db.select<{ code: string | null }[]>(
      "SELECT MAX(code) AS code FROM invoices",
    );
    const code = nextInvoiceCode(rows[0]?.code ? [rows[0].code] : []);
    const stamp = clock.next();
    const result = await db.execute(
      `INSERT INTO invoices (entity_id, code, label, issue_date, created_at, updated_at,
                             public_id, hlc, device_id, revision)
       VALUES ($1, $2, $3, $4, ${now}, ${now}, $5, $6, $7, 1)`,
      [entityId, code, label, issueDate, crypto.randomUUID(), stamp, deviceId],
    );
    const id = Number(result.lastInsertId);
    await enqueue("invoices", id, "upsert", stamp);
    const invoice = (
      await db.select<Invoice[]>(
        `SELECT id, entity_id, code, label, issue_date, created_at, updated_at
         FROM invoices WHERE id = $1`,
        [id],
      )
    ).at(0);
    if (!invoice) throw new Error(`Invoice ${id} missing after insert`);
    return invoice;
  };

  const touch = async (invoiceId: number) => {
    const stamp = clock.next();
    const invoice = (
      await db.select<{ entity_id: number }[]>("SELECT entity_id FROM invoices WHERE id = $1", [
        invoiceId,
      ])
    ).at(0);
    const targets: [SyncEntityType, number][] = [["invoices", invoiceId]];
    if (invoice) targets.push(["entities", invoice.entity_id]);
    for (const [table, id] of targets) {
      await markMutation(table, id, "upsert", stamp);
    }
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

  const softDeleteTree = async (table: SyncEntityType, id: number) => {
    const groupId = crypto.randomUUID();
    const stamp = clock.next();
    // Categories keep their lines; only the category itself is tombstoned.
    const lineRows =
      table === "categories"
        ? []
        : await db.select<{ id: number }[]>(
            table === "entities"
              ? `SELECT l.id FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
                 WHERE i.entity_id = $1 AND l.deleted_at IS NULL`
              : table === "invoices"
                ? "SELECT id FROM invoice_lines WHERE invoice_id = $1 AND deleted_at IS NULL"
                : "SELECT id FROM invoice_lines WHERE id = $1 AND deleted_at IS NULL",
            [id],
          );
    // Parents first so a remote device can resolve children while applying.
    if (table !== "invoice_lines") {
      await markMutation(table, id, "delete", stamp, groupId);
    }
    if (table === "entities") {
      const invoiceIds = (
        await db.select<{ id: number }[]>(
          "SELECT id FROM invoices WHERE entity_id = $1 AND deleted_at IS NULL",
          [id],
        )
      ).map((row) => row.id);
      for (const invoiceId of invoiceIds) {
        await markMutation("invoices", invoiceId, "delete", stamp, groupId);
      }
    }
    for (const row of lineRows) {
      await markMutation("invoice_lines", row.id, "delete", stamp, groupId);
    }
  };

  async function localIdForChange(change: SyncChange): Promise<number | null> {
    const payload = change.payload;
    if (change.entityType === "invoices") {
      return localIdOf("entities", payload.entityPublicId);
    }
    if (change.entityType === "invoice_lines") {
      return localIdOf("invoices", payload.invoicePublicId);
    }
    return null;
  }

  async function writeSyncedRow(change: SyncChange, parentId: number | null) {
    const payload = change.payload;
    const text = (key: string) => (typeof payload[key] === "string" ? (payload[key] as string) : "");
    const nullableText = (key: string) =>
      typeof payload[key] === "string" ? (payload[key] as string) : null;
    const numeric = (key: string, fallback: number) =>
      typeof payload[key] === "number" ? (payload[key] as number) : fallback;
    const flag = (key: string) => (payload[key] === true ? 1 : 0);

    let columns: Record<string, unknown>;
    if (change.entityType === "entities") {
      columns = {
        name: text("name"),
        kind: nullableText("kind"),
        phone: text("phone"),
        email: text("email"),
        emoji: text("emoji"),
        note: text("note"),
      };
    } else if (change.entityType === "categories") {
      columns = {
        name: text("name"),
        color: text("color"),
        emoji: text("emoji"),
        sort_order: numeric("sortOrder", 0),
        archived: flag("archived"),
      };
    } else if (change.entityType === "invoices") {
      columns = {
        entity_id: parentId,
        code: text("code"),
        label: nullableText("label"),
        issue_date: text("issueDate"),
      };
    } else {
      columns = {
        invoice_id: parentId,
        category_id: await localIdOf("categories", payload.categoryPublicId),
        description: text("description"),
        amount_minor: numeric("amountMinor", 0),
      };
    }

    Object.assign(columns, {
      public_id: change.recordPublicId,
      created_at: text("createdAt") || nowIso(),
      updated_at: text("updatedAt") || nowIso(),
      deleted_at: nullableText("deletedAt"),
      deleted_group_id: nullableText("deletedGroupId"),
      revision: numeric("revision", 1),
      hlc: change.hlc,
      device_id: change.deviceId,
      server_seq: change.seq > 0 ? change.seq : null,
    });

    const existing = await localIdOf(change.entityType, change.recordPublicId);
    const keys = Object.keys(columns);
    const values = Object.values(columns);
    if (existing !== null) {
      // Conflict replies carry no server sequence; never erase a known cursor.
      const keysToWrite = change.seq > 0 ? keys : keys.filter((key) => key !== "server_seq");
      const valuesToWrite = change.seq > 0 ? values : values.slice(0, -1);
      const assignments = keysToWrite.map((key, index) => `${key} = $${index + 1}`).join(", ");
      await db.execute(
        `UPDATE ${change.entityType} SET ${assignments} WHERE id = $${valuesToWrite.length + 1}`,
        [...valuesToWrite, existing],
      );
      return;
    }

    const placeholders = keys.map((_, index) => `$${index + 1}`).join(", ");
    await db.execute(
      `INSERT INTO ${change.entityType} (${keys.join(", ")}) VALUES (${placeholders})`,
      values,
    );
  }

  return {
    listEntities: () =>
      db.select<Entity[]>(
        `SELECT id, name, kind, phone, email, emoji, note, created_at, updated_at
         FROM entities WHERE deleted_at IS NULL ORDER BY updated_at DESC, id DESC`,
      ),

    createEntity: async ({ name, kind = null, phone = "", email = "", emoji = "💬", note = "" }) => {
      const stamp = clock.next();
      const result = await db.execute(
        `INSERT INTO entities (name, kind, phone, email, emoji, note, created_at, updated_at,
                               public_id, hlc, device_id, revision)
         VALUES ($1, $2, $3, $4, $5, $6, ${now}, ${now}, $7, $8, $9, 1)`,
        [name, kind, phone, email, emoji, note, crypto.randomUUID(), stamp, deviceId],
      );
      const id = Number(result.lastInsertId);
      await enqueue("entities", id, "upsert", stamp);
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
      const stamp = clock.next();
      const values: unknown[] = [];
      const fields = patchFields(
        patch as Record<string, unknown>,
        ["name", "kind", "phone", "email", "emoji", "note"],
        now,
        values,
      );
      values.push(id);
      await db.execute(`UPDATE entities SET ${fields} WHERE id = $${values.length}`, values);
      await markMutation("entities", id, "upsert", stamp);
    },

    deleteEntity: async (id) => softDeleteTree("entities", id),

    listInvoices: (entityId) =>
      db.select<Invoice[]>(
        `SELECT id, entity_id, code, label, issue_date, created_at, updated_at
         FROM invoices WHERE entity_id = $1 AND deleted_at IS NULL ORDER BY id ASC`,
        [entityId],
      ),

    createInvoice: ({ entityId, label = null, issueDate }) =>
      insertInvoice(entityId, label, issueDate ?? today()),

    renameInvoice: async (id, label) => {
      const stamp = clock.next();
      await db.execute(
        `UPDATE invoices SET label = $1, updated_at = ${now} WHERE id = $2`,
        [label, id],
      );
      await markMutation("invoices", id, "upsert", stamp);
    },

    deleteInvoice: async (id) => softDeleteTree("invoices", id),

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
         LEFT JOIN invoice_lines l ON l.invoice_id = i.id AND l.deleted_at IS NULL
         WHERE i.deleted_at IS NULL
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
         FROM invoice_lines WHERE invoice_id = $1 AND deleted_at IS NULL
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
         WHERE invoice_id = $1 AND deleted_at IS NULL ${olderThan}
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
      const stamp = clock.next();
      const result = await db.execute(
        `INSERT INTO invoice_lines (invoice_id, category_id, description, amount_minor, created_at,
                                    updated_at, public_id, hlc, device_id, revision)
         VALUES ($1, $2, $3, $4, ${now}, ${now}, $5, $6, $7, 1)`,
        [invoiceId, categoryId, description, amountMinor, crypto.randomUUID(), stamp, deviceId],
      );
      await enqueue("invoice_lines", Number(result.lastInsertId), "upsert", stamp);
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
      const stamp = clock.next();
      const invoice = (
        await db.select<{ invoice_id: number }[]>(
          "SELECT invoice_id FROM invoice_lines WHERE id = $1",
          [id],
        )
      ).at(0);
      values.push(id);
      await db.execute(`UPDATE invoice_lines SET ${fields.join(", ")} WHERE id = $${values.length}`, values);
      await markMutation("invoice_lines", id, "upsert", stamp);
      if (invoice) await touch(invoice.invoice_id);
    },

    removeInvoiceLine: async (id) => softDeleteTree("invoice_lines", id),

    listCategories: async () =>
      (await db.select<CategoryRow[]>(
        `SELECT id, name, color, emoji, sort_order, archived, created_at, updated_at
         FROM categories WHERE deleted_at IS NULL ORDER BY sort_order ASC, id ASC`,
      )).map(category),

    createCategory: async ({ name, color = "", emoji = "" }) => {
      const rows = await db.select<{ next_order: number }[]>(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM categories",
      );
      const stamp = clock.next();
      const result = await db.execute(
        `INSERT INTO categories (name, color, emoji, sort_order, archived, created_at, updated_at,
                                 public_id, hlc, device_id, revision)
         VALUES ($1, $2, $3, $4, 0, ${now}, ${now}, $5, $6, $7, 1)`,
        [name, color, emoji, rows[0]?.next_order ?? 1, crypto.randomUUID(), stamp, deviceId],
      );
      const id = Number(result.lastInsertId);
      await enqueue("categories", id, "upsert", stamp);
      const row = (
        await db.select<CategoryRow[]>(
          `SELECT id, name, color, emoji, sort_order, archived, created_at, updated_at
           FROM categories WHERE id = $1`,
          [id],
        )
      ).at(0);
      if (!row) throw new Error(`Category ${id} missing after insert`);
      return category(row);
    },

    updateCategory: async (id, patch: CategoryPatch) => {
      const stamp = clock.next();
      const values: unknown[] = [];
      const fields = patchFields(
        patch as Record<string, unknown>,
        ["name", "color", "emoji", "sort_order", "archived"],
        now,
        values,
      );
      values.push(id);
      await db.execute(`UPDATE categories SET ${fields} WHERE id = $${values.length}`, values);
      await markMutation("categories", id, "upsert", stamp);
    },

    deleteCategory: async (id) => softDeleteTree("categories", id),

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
         WHERE l.deleted_at IS NULL ${clause.sql}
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
         FROM invoice_lines WHERE deleted_at IS NULL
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
         WHERE l.deleted_at IS NULL AND i.deleted_at IS NULL AND e.deleted_at IS NULL ${clause.sql}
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
      const clause = filterClause(filter, "l.created_at", 2);
      const totals = (
        await db.select<{ total: number; count: number; invoice_count: number }[]>(
          `SELECT COALESCE(SUM(l.amount_minor), 0) AS total,
                  COUNT(l.id) AS count,
                  COUNT(DISTINCT i.id) AS invoice_count
           FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
           WHERE i.entity_id = $1 AND l.deleted_at IS NULL AND i.deleted_at IS NULL ${clause.sql}`,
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
         WHERE i.entity_id = $1 AND l.deleted_at IS NULL AND i.deleted_at IS NULL ${clause.sql}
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
         WHERE i.entity_id = $1 AND l.deleted_at IS NULL AND i.deleted_at IS NULL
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

    // ---- Sync support ----------------------------------------------------

    listTrashed: async (entityType) => {
      const tables = entityType ? [entityType] : SYNC_ENTITY_TYPES;
      const rows: TrashedRow[] = [];
      for (const table of tables) {
        const found = await db.select<{ id: number; public_id: string; deleted_at: string; deleted_group_id: string | null }[]>(
          `SELECT id, public_id, deleted_at, deleted_group_id FROM ${table}
           WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC`,
        );
        for (const row of found) {
          rows.push({
            entityType: table,
            publicId: row.public_id,
            deletedAt: row.deleted_at,
            deletedGroupId: row.deleted_group_id,
            payload: await snapshot(table, row.id),
          });
        }
      }
      return rows.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    },

    restoreDeletedGroup: async (deletedGroupId) => {
      const stamp = clock.next();
      // Parents first: invoices need entities, lines need invoices.
      for (const table of ["entities", "categories", "invoices", "invoice_lines"] as const) {
        const rows = await db.select<{ id: number }[]>(
          `SELECT id FROM ${table} WHERE deleted_group_id = $1`,
          [deletedGroupId],
        );
        for (const row of rows) await markMutation(table, row.id, "restore", stamp);
      }
    },

    restoreTrashedRow: async (entityType, publicId) => {
      const id = await localIdOf(entityType, publicId);
      if (id === null) return;
      await markMutation(entityType, id, "restore", clock.next());
    },

    listSyncEvents: async (unreadOnly = false) => {
      const rows = await db.select<SyncEventRow[]>(
        `SELECT id, server_seq, entity_type, record_public_id, operation, summary, payload,
                received_at, seen_at
         FROM sync_events ${unreadOnly ? "WHERE seen_at IS NULL" : ""}
         ORDER BY server_seq DESC`,
      );
      return rows.map(
        (row): SyncEvent => ({
          id: String(row.id),
          serverSeq: row.server_seq,
          entityType: row.entity_type,
          recordPublicId: row.record_public_id,
          operation: row.operation,
          summary: row.summary,
          payload: json(row.payload),
          receivedAt: row.received_at,
          seenAt: row.seen_at,
        }),
      );
    },

    markSyncEventsSeen: async (ids) => {
      if (ids.length === 0) return;
      const values = ids.map((id) => Number(id)).filter(Number.isFinite);
      if (values.length === 0) return;
      const placeholders = values.map((_, index) => `$${index + 1}`).join(", ");
      await db.execute(
        `UPDATE sync_events SET seen_at = ${now} WHERE id IN (${placeholders})`,
        values,
      );
    },

    getSyncState: async () => {
      const row = await loadSyncState();
      return {
        deviceId: row.device_id,
        userId: row.user_id,
        serverUrl: row.server_url,
        lastPullSeq: row.last_pull_seq,
        lastPushAt: row.last_push_at,
        lastPullAt: row.last_pull_at,
        status: row.status,
        blockedReason: row.blocked_reason,
        apiVersion: row.api_version,
      } satisfies SyncState;
    },

    updateSyncState: async (patch) => {
      const mapping: Record<keyof SyncState, string> = {
        deviceId: "device_id",
        userId: "user_id",
        serverUrl: "server_url",
        lastPullSeq: "last_pull_seq",
        lastPushAt: "last_push_at",
        lastPullAt: "last_pull_at",
        status: "status",
        blockedReason: "blocked_reason",
        apiVersion: "api_version",
      };
      const fields: string[] = [];
      const values: unknown[] = [];
      for (const [key, column] of Object.entries(mapping)) {
        const value = patch[key as keyof SyncState];
        if (value === undefined) continue;
        fields.push(`${column} = $${values.length + 1}`);
        values.push(value);
      }
      if (fields.length === 0) return;
      await db.execute(`UPDATE sync_state SET ${fields.join(", ")} WHERE id = 1`, values);
    },

    getOutbox: async () => {
      const rows = await db.select<OutboxRowDb[]>(
        `SELECT id, entity_type, record_public_id, operation, payload, hlc, device_id,
                created_at, attempts, last_error
         FROM outbox ORDER BY created_at ASC, rowid ASC`,
      );
      return rows.map(
        (row): OutboxRow => ({
          id: row.id,
          entityType: row.entity_type,
          recordPublicId: row.record_public_id,
          operation: row.operation,
          payload: json(row.payload),
          hlc: row.hlc,
          deviceId: row.device_id,
          createdAt: row.created_at,
          attempts: row.attempts,
          lastError: row.last_error,
        }),
      );
    },

    clearOutboxIds: async (ids) => {
      if (ids.length === 0) return;
      const placeholders = ids.map((_, index) => `$${index + 1}`).join(", ");
      await db.execute(`DELETE FROM outbox WHERE id IN (${placeholders})`, ids);
    },

    recordOutboxFailure: async (ids, error) => {
      if (ids.length === 0) return;
      const placeholders = ids.map((_, index) => `$${index + 2}`).join(", ");
      await db.execute(
        `UPDATE outbox SET attempts = attempts + 1, last_error = $1 WHERE id IN (${placeholders})`,
        [error, ...ids],
      );
    },

    applyRemoteChanges: async (changes) => {
      for (const change of changes) {
        clock.observe(change.hlc);
        const existing = await db.select<{ hlc: string; device_id: string }[]>(
          `SELECT hlc, device_id FROM ${change.entityType} WHERE public_id = $1`,
          [change.recordPublicId],
        );
        const current = existing.at(0);
        if (current) {
          const incoming = { hlc: change.hlc, deviceId: change.deviceId };
          const stored = { hlc: current.hlc, deviceId: current.device_id };
          if (compareVersions(incoming, stored) <= 0) {
            if (change.seq > 0) {
              await db.execute(
                `INSERT OR IGNORE INTO sync_events
                 (server_seq, entity_type, record_public_id, operation, summary, payload,
                  received_at, seen_at)
                 VALUES ($1, $2, $3, $4, $5, $6, ${now}, NULL)`,
                [
                  change.seq,
                  change.entityType,
                  change.recordPublicId,
                  change.operation,
                  `Remote ${change.operation} superseded locally`,
                  JSON.stringify(change.payload),
                ],
              );
            }
            continue;
          }
        }

        const parentId = await localIdForChange(change);
        if (
          (change.entityType === "invoices" || change.entityType === "invoice_lines") &&
          parentId === null
        ) {
          continue;
        }
        await writeSyncedRow(change, parentId);
        if (change.seq > 0) {
          await db.execute(
            `INSERT OR IGNORE INTO sync_events
             (server_seq, entity_type, record_public_id, operation, summary, payload,
              received_at, seen_at)
             VALUES ($1, $2, $3, $4, $5, $6, ${now}, NULL)`,
            [
              change.seq,
              change.entityType,
              change.recordPublicId,
              change.operation,
              `Remote ${change.operation} applied`,
              JSON.stringify(change.payload),
            ],
          );
        }
      }
      const latestSeq = changes.at(-1)?.seq;
      if (latestSeq !== undefined) {
        await db.execute(
          "UPDATE sync_state SET last_pull_seq = MAX(last_pull_seq, $1) WHERE id = 1",
          [latestSeq],
        );
      }
    },
  };
}
