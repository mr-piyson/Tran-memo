import { Elysia } from 'elysia';
import { PULL_PAGE_SIZE } from './config';
import { sql } from './db';
import { compareVersionStamps } from './hlc';
import {
  checkSyncHeaders,
  syncVersionResponse,
  type HeaderBag,
} from './protocol';
import { resolveBearerSession } from './auth';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ENTITY_TYPES = [
  'entities',
  'invoices',
  'invoice_lines',
  'categories',
] as const;

const OPERATIONS = ['upsert', 'delete', 'restore'] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];
export type MutationOperation = (typeof OPERATIONS)[number];

export interface JsonObject {
  [key: string]: string | number | boolean | null | JsonObject | JsonValue[];
}

export type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];

export interface SyncMutation {
  id: string;
  entityType: EntityType;
  recordPublicId: string;
  operation: MutationOperation;
  payload: JsonObject;
  hlc: string;
  deviceId: string;
}

export interface AuthoritativeRow {
  mutationId: string;
  entityType: EntityType;
  recordPublicId: string;
  payload: JsonObject;
  hlc: string;
  deviceId: string;
}

interface StoredRow {
  hlc: string;
  device_id: string;
  payload: JsonObject;
}

interface PullRow {
  seq: string | number;
  entity_type: EntityType;
  record_public_id: string;
  operation: MutationOperation;
  payload: JsonObject;
  hlc: string;
  device_id: string;
  changed_at: Date;
}

export function isUuidString(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function isEntityType(value: unknown): value is EntityType {
  return typeof value === 'string' && (ENTITY_TYPES as readonly string[]).includes(value);
}

function isOperation(value: unknown): value is MutationOperation {
  return typeof value === 'string' && (OPERATIONS as readonly string[]).includes(value);
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMutation(value: unknown): SyncMutation | null {
  if (!isJsonObject(value)) return null;
  if (!isUuidString(value.id)) return null;
  if (!isEntityType(value.entityType)) return null;
  if (!isUuidString(value.recordPublicId)) return null;
  if (!isOperation(value.operation)) return null;
  if (!isJsonObject(value.payload)) return null;
  if (typeof value.hlc !== 'string' || value.hlc.length === 0) return null;
  if (!isUuidString(value.deviceId)) return null;
  return {
    id: value.id,
    entityType: value.entityType,
    recordPublicId: value.recordPublicId,
    operation: value.operation,
    payload: value.payload,
    hlc: value.hlc,
    deviceId: value.deviceId,
  };
}

export function parsePushBody(body: unknown): SyncMutation[] | null {
  if (!isJsonObject(body) || !Array.isArray(body.mutations)) return null;
  const mutations: SyncMutation[] = [];
  for (const raw of body.mutations) {
    const mutation = parseMutation(raw);
    if (mutation === null) return null;
    mutations.push(mutation);
  }
  return mutations;
}

function parseSince(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function parseDeviceId(value: unknown): string | null {
  return isUuidString(value) ? value : null;
}

function readString(payload: JsonObject, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value: unknown = payload[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

function softDeleteFields(
  operation: MutationOperation,
  payload: JsonObject,
): { deletedAt: Date | null; deletedGroupId: string | null } {
  if (operation !== 'delete') return { deletedAt: null, deletedGroupId: null };

  const rawDeletedAt = readString(payload, ['deleted_at', 'deletedAt']);
  const parsed = rawDeletedAt === null ? Number.NaN : Date.parse(rawDeletedAt);
  const deletedAt = Number.isNaN(parsed) ? new Date() : new Date(parsed);

  const rawGroupId = readString(payload, ['deleted_group_id', 'deletedGroupId']);
  const deletedGroupId = isUuidString(rawGroupId) ? rawGroupId : null;
  return { deletedAt, deletedGroupId };
}

function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

const protectedSyncRoutes = new Elysia()
  .derive(({ headers, status: routeStatus }) => {
    const check = checkSyncHeaders(headers as HeaderBag);
    if (!check.ok) throw routeStatus(check.status, check.body);
    return {};
  })
  .derive(async ({ headers, status: routeStatus }) => {
    const session = await resolveBearerSession(headers.authorization);
    if (session === null) throw routeStatus(401, { code: 'UNAUTHORIZED' });
    return { auth: session };
  })
  .post('/sync/push', async ({ body, auth, status: routeStatus }) => {
    const mutations = parsePushBody(body);
    if (mutations === null) return routeStatus(400, { code: 'INVALID_PUSH_BODY' });

    const result = await sql.begin(async (tx) => {
      const accepted: string[] = [];
      const authoritative: AuthoritativeRow[] = [];

      for (const mutation of mutations) {
        const applied = await tx<{ mutation_id: string }[]>`
          SELECT mutation_id::text AS mutation_id
          FROM applied_mutations
          WHERE mutation_id = ${mutation.id}
        `;
        if (applied.length > 0) {
          accepted.push(mutation.id);
          continue;
        }

        // Serializes concurrent pushes touching the same logical record.
        await tx`
          SELECT pg_advisory_xact_lock(
            hashtext(${`${auth.userId}:${mutation.entityType}:${mutation.recordPublicId}`})
          )
        `;

        const storedRows = await tx<StoredRow[]>`
          SELECT hlc, device_id::text AS device_id, payload
          FROM sync_rows
          WHERE user_id = ${auth.userId}
            AND entity_type = ${mutation.entityType}
            AND public_id = ${mutation.recordPublicId}
        `;
        const stored = storedRows[0];
        const incoming = { hlc: mutation.hlc, deviceId: mutation.deviceId };

        if (
          stored !== undefined &&
          compareVersionStamps(incoming, { hlc: stored.hlc, deviceId: stored.device_id }) <= 0
        ) {
          authoritative.push({
            mutationId: mutation.id,
            entityType: mutation.entityType,
            recordPublicId: mutation.recordPublicId,
            payload: stored.payload,
            hlc: stored.hlc,
            deviceId: stored.device_id,
          });
          await tx`
            INSERT INTO applied_mutations (mutation_id, user_id)
            VALUES (${mutation.id}, ${auth.userId})
            ON CONFLICT (mutation_id) DO NOTHING
          `;
          accepted.push(mutation.id);
          continue;
        }

        const changeRows = await tx<{ seq: string | number }[]>`
          INSERT INTO sync_changes
            (user_id, entity_type, record_public_id, operation, payload, hlc, device_id)
          VALUES
            (${auth.userId}, ${mutation.entityType}, ${mutation.recordPublicId},
             ${mutation.operation}, ${tx.json(mutation.payload)}, ${mutation.hlc}, ${mutation.deviceId})
          RETURNING seq
        `;
        const serverSeq = toNumber(changeRows[0]?.seq);
        const softDelete = softDeleteFields(mutation.operation, mutation.payload);

        await tx`
          INSERT INTO sync_rows
            (user_id, entity_type, public_id, payload, updated_at, deleted_at,
             deleted_group_id, revision, hlc, device_id, server_seq)
          VALUES
            (${auth.userId}, ${mutation.entityType}, ${mutation.recordPublicId},
             ${tx.json(mutation.payload)}, now(), ${softDelete.deletedAt}, ${softDelete.deletedGroupId},
             1, ${mutation.hlc}, ${mutation.deviceId}, ${serverSeq})
          ON CONFLICT (user_id, entity_type, public_id) DO UPDATE SET
            payload = EXCLUDED.payload,
            updated_at = now(),
            deleted_at = EXCLUDED.deleted_at,
            deleted_group_id = EXCLUDED.deleted_group_id,
            revision = COALESCE(sync_rows.revision, 0) + 1,
            hlc = EXCLUDED.hlc,
            device_id = EXCLUDED.device_id,
            server_seq = EXCLUDED.server_seq
        `;

        await tx`
          INSERT INTO applied_mutations (mutation_id, user_id)
          VALUES (${mutation.id}, ${auth.userId})
          ON CONFLICT (mutation_id) DO NOTHING
        `;
        accepted.push(mutation.id);
      }

      const seqRows = await tx<{ max_seq: string | number | null }[]>`
        SELECT COALESCE(MAX(seq), 0) AS max_seq
        FROM sync_changes
        WHERE user_id = ${auth.userId}
      `;
      return { accepted, serverSeq: toNumber(seqRows[0]?.max_seq), authoritative };
    });

    return result;
  })
  .get('/sync/pull', async ({ query, auth, status: routeStatus }) => {
    const queryBag = query as Record<string, unknown>;
    const since = parseSince(queryBag.since);
    const deviceId = parseDeviceId(queryBag.deviceId);
    if (since === null || deviceId === null) {
      return routeStatus(400, { code: 'INVALID_PULL_QUERY' });
    }

    const rows = await sql<PullRow[]>`
      SELECT seq, entity_type, record_public_id, operation, payload, hlc,
             device_id::text AS device_id, changed_at
      FROM sync_changes
      WHERE user_id = ${auth.userId} AND seq > ${since}
      ORDER BY seq ASC
      LIMIT ${PULL_PAGE_SIZE + 1}
    `;
    const hasMore = rows.length > PULL_PAGE_SIZE;
    const page = hasMore ? rows.slice(0, PULL_PAGE_SIZE) : rows;
    const cursor = toNumber(page[page.length - 1]?.seq ?? since);

    await sql`
      INSERT INTO sync_device_state (user_id, device_id, last_pull_seq, last_seen_at)
      VALUES (${auth.userId}, ${deviceId}, ${cursor}, now())
      ON CONFLICT (user_id, device_id) DO UPDATE SET
        last_pull_seq = GREATEST(sync_device_state.last_pull_seq, EXCLUDED.last_pull_seq),
        last_seen_at = now()
    `;

    return {
      changes: page.map((row) => ({
        seq: toNumber(row.seq),
        entityType: row.entity_type,
        recordPublicId: row.record_public_id,
        operation: row.operation,
        payload: row.payload,
        hlc: row.hlc,
        deviceId: row.device_id,
        changedAt: row.changed_at.toISOString(),
      })),
      cursor,
      hasMore,
    };
  });

export const syncRoutes = new Elysia()
  .get('/sync/version', () => syncVersionResponse())
  .use(protectedSyncRoutes);
