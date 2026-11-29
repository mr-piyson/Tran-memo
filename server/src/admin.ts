import { Elysia } from 'elysia';
import {
  hashPassword,
  isUserRole,
  isValidEmail,
  isValidPassword,
  loadUser,
  resolveBearerSession,
  type UserRole,
} from './auth';
import { sql } from './db';
import { isUuidString } from './sync';

export interface AccountView {
  id: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AccountRow {
  id: string;
  email: string;
  role: string;
  active: boolean;
  created_at: Date;
  updated_at: Date;
}

function toAccountView(row: AccountRow): AccountView {
  return {
    id: row.id,
    email: row.email,
    role: isUserRole(row.role) ? row.role : 'user',
    active: row.active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface AccountCreateInput {
  email: string;
  password: string;
  role: UserRole;
}

export function parseAccountCreate(body: unknown): AccountCreateInput | null {
  if (!isRecord(body)) return null;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const role = body.role === undefined ? 'user' : body.role;
  if (!isValidEmail(email) || !isValidPassword(password) || !isUserRole(role)) return null;
  return { email, password, role };
}

export interface AccountUpdateInput {
  email?: string;
  password?: string;
  role?: UserRole;
  active?: boolean;
}

export function parseAccountUpdate(body: unknown): AccountUpdateInput | null {
  if (!isRecord(body)) return null;
  const update: AccountUpdateInput = {};
  if ('email' in body) {
    if (typeof body.email !== 'string') return null;
    const email = body.email.trim().toLowerCase();
    if (!isValidEmail(email)) return null;
    update.email = email;
  }
  if ('password' in body) {
    if (typeof body.password !== 'string' || !isValidPassword(body.password)) return null;
    update.password = body.password;
  }
  if ('role' in body) {
    if (!isUserRole(body.role)) return null;
    update.role = body.role;
  }
  if ('active' in body) {
    if (typeof body.active !== 'boolean') return null;
    update.active = body.active;
  }
  return Object.keys(update).length === 0 ? null : update;
}

/** Only real credential/access changes invalidate an account's sessions. */
export function shouldRevokeSessions(
  input: AccountUpdateInput,
  existing: { role: UserRole; active: boolean },
): boolean {
  return (
    input.password !== undefined ||
    (input.role !== undefined && input.role !== existing.role) ||
    (input.active !== undefined && input.active !== existing.active)
  );
}

/** Block self-lockout and removing the last remaining active admin. */
export function canRestrictAccount(
  target: { id: string; role: UserRole },
  actorId: string,
  adminCount: number,
): boolean {
  if (target.id === actorId) return false;
  return target.role !== 'admin' || adminCount > 1;
}

function parsePage(value: unknown, fallback: number, max: number): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? Math.min(parsed, max) : fallback;
}

async function activeAdminCount(): Promise<number> {
  const rows = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM users WHERE role = 'admin' AND active
  `;
  return rows[0]?.count ?? 0;
}

async function findAccount(id: string): Promise<AccountRow | null> {
  const rows = await sql<AccountRow[]>`
    SELECT id::text, email, role, active, created_at, updated_at
    FROM users WHERE id = ${id}
  `;
  return rows[0] ?? null;
}

const adminGuardRoutes = new Elysia()
  .derive(async ({ headers, status: routeStatus }) => {
    const session = await resolveBearerSession(headers.authorization);
    if (session === null) throw routeStatus(401, { code: 'UNAUTHORIZED' });
    const user = await loadUser(session.userId);
    if (user === null || !user.active || user.role !== 'admin') {
      throw routeStatus(403, { code: 'FORBIDDEN' });
    }
    return { actorId: user.id };
  })
  .get('/admin/accounts', async ({ query }) => {
    const limit = parsePage(query.limit, 50, 200);
    const offset = parsePage(query.offset, 0, 1_000_000);
    const rows = await sql<AccountRow[]>`
      SELECT id::text, email, role, active, created_at, updated_at
      FROM users
      ORDER BY created_at DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
    const totals = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM users
    `;
    return { accounts: rows.map(toAccountView), total: totals[0]?.count ?? 0 };
  })
  .get('/admin/accounts/:id', async ({ params, status: routeStatus }) => {
    if (!isUuidString(params.id)) return routeStatus(400, { code: 'INVALID_ACCOUNT_ID' });
    const row = await findAccount(params.id);
    if (row === null) return routeStatus(404, { code: 'ACCOUNT_NOT_FOUND' });
    return toAccountView(row);
  })
  .post('/admin/accounts', async ({ body, status: routeStatus }) => {
    const input = parseAccountCreate(body);
    if (input === null) return routeStatus(400, { code: 'INVALID_ACCOUNT' });
    const passwordHash = await hashPassword(input.password);
    const rows = await sql<AccountRow[]>`
      INSERT INTO users (email, password_hash, role)
      VALUES (${input.email}, ${passwordHash}, ${input.role})
      ON CONFLICT (email) DO NOTHING
      RETURNING id::text, email, role, active, created_at, updated_at
    `;
    const row = rows[0];
    if (row === undefined) return routeStatus(409, { code: 'EMAIL_TAKEN' });
    return toAccountView(row);
  })
  .patch('/admin/accounts/:id', async ({ params, body, actorId, status: routeStatus }) => {
    const input = parseAccountUpdate(body);
    if (input === null) return routeStatus(400, { code: 'INVALID_ACCOUNT' });
    if (!isUuidString(params.id)) return routeStatus(400, { code: 'INVALID_ACCOUNT_ID' });

    const existing = await findAccount(params.id);
    if (existing === null) return routeStatus(404, { code: 'ACCOUNT_NOT_FOUND' });
    const existingRole = isUserRole(existing.role) ? existing.role : 'user';
    const restricting =
      (input.role !== undefined && input.role !== 'admin' && existingRole === 'admin') ||
      (input.active === false && existing.active);
    if (
      restricting &&
      !canRestrictAccount(
        { id: existing.id, role: existingRole },
        actorId,
        await activeAdminCount(),
      )
    ) {
      return routeStatus(409, { code: 'LAST_ADMIN_OR_SELF' });
    }

    if (input.email !== undefined && input.email !== existing.email) {
      const conflicts = await sql<{ id: string }[]>`
        SELECT id::text FROM users WHERE email = ${input.email} AND id <> ${params.id}
      `;
      if (conflicts.length > 0) return routeStatus(409, { code: 'EMAIL_TAKEN' });
    }

    const passwordHash = input.password === undefined ? null : await hashPassword(input.password);
    const rows = await sql<AccountRow[]>`
      UPDATE users SET
        email = COALESCE(${input.email ?? null}, email),
        password_hash = COALESCE(${passwordHash}, password_hash),
        role = COALESCE(${input.role ?? null}, role),
        active = COALESCE(${input.active ?? null}, active),
        updated_at = now()
      WHERE id = ${params.id}
      RETURNING id::text, email, role, active, created_at, updated_at
    `;
    const updated = rows[0];
    if (updated === undefined) return routeStatus(404, { code: 'ACCOUNT_NOT_FOUND' });

    if (shouldRevokeSessions(input, { role: existingRole, active: existing.active })) {
      await sql`DELETE FROM sessions WHERE user_id = ${params.id}`;
    }
    return toAccountView(updated);
  })
  .delete('/admin/accounts/:id', async ({ params, actorId, status: routeStatus }) => {
    if (!isUuidString(params.id)) return routeStatus(400, { code: 'INVALID_ACCOUNT_ID' });
    const existing = await findAccount(params.id);
    if (existing === null) return routeStatus(404, { code: 'ACCOUNT_NOT_FOUND' });
    const existingRole = isUserRole(existing.role) ? existing.role : 'user';
    if (
      !canRestrictAccount(
        { id: existing.id, role: existingRole },
        actorId,
        await activeAdminCount(),
      )
    ) {
      return routeStatus(409, { code: 'LAST_ADMIN_OR_SELF' });
    }
    await sql`
      UPDATE users SET active = false, updated_at = now() WHERE id = ${params.id}
    `;
    await sql`DELETE FROM sessions WHERE user_id = ${params.id}`;
    return { ok: true };
  });

export const adminRoutes = adminGuardRoutes;
