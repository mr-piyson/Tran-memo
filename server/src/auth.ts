import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { Options as Argon2Options } from '@node-rs/argon2';
import { Elysia } from 'elysia';
import { sql } from './db';
import { parseBearerToken } from './ws';

const ARGON2ID = 2 as NonNullable<Argon2Options['algorithm']>;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
// Fixed key so every server process contends on the same one-time bootstrap.
const BOOTSTRAP_LOCK_KEY = 5_424_594_163;

export type UserRole = 'user' | 'admin';
const USER_ROLES: readonly UserRole[] = ['user', 'admin'];

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

export interface SessionIdentity {
  userId: string;
  tokenHash: string;
}

export interface UserView {
  id: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

interface UserRow {
  id: string;
  email: string;
  role: string;
  active: boolean;
  created_at: Date;
}

interface LoginRow extends UserRow {
  password_hash: string;
}

export async function hashPassword(password: string): Promise<string> {
  return hash(password, { algorithm: ARGON2ID });
}

export async function checkPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email);
}

export function isValidPassword(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
}

export async function loadUser(userId: string): Promise<UserView | null> {
  const rows = await sql<UserRow[]>`
    SELECT id::text, email, role, active, created_at FROM users WHERE id = ${userId}
  `;
  const row = rows[0];
  return row === undefined ? null : toUserView(row);
}

function toUserView(row: UserRow): UserView {
  return {
    id: row.id,
    email: row.email,
    role: isUserRole(row.role) ? row.role : 'user',
    active: row.active,
    createdAt: row.created_at.toISOString(),
  };
}

/** Any admin account, active or not, closes the one-time bootstrap window. */
export async function adminExists(): Promise<boolean> {
  const rows = await sql<{ present: boolean }[]>`
    SELECT EXISTS(SELECT 1 FROM users WHERE role = 'admin') AS present
  `;
  return rows[0]?.present ?? false;
}

export async function resolveSessionByToken(token: string): Promise<SessionIdentity | null> {
  const tokenHash = hashSessionToken(token);
  const rows = await sql<{ user_id: string }[]>`
    SELECT s.user_id::text AS user_id
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash}
      AND (s.expires_at IS NULL OR s.expires_at > now())
      AND u.active
  `;
  const row = rows[0];
  return row === undefined ? null : { userId: row.user_id, tokenHash };
}

export async function resolveBearerSession(
  authorizationHeader: string | undefined | null,
): Promise<SessionIdentity | null> {
  const token = parseBearerToken(authorizationHeader);
  return token === null ? null : resolveSessionByToken(token);
}

async function createSession(userId: string): Promise<string> {
  const token = generateSessionToken();
  await sql`
    INSERT INTO sessions (user_id, token_hash)
    VALUES (${userId}, ${hashSessionToken(token)})
  `;
  return token;
}

interface Credentials {
  email: string;
  password: string;
}

export function parseCredentials(body: unknown): Credentials | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  if (!isValidEmail(email) || !isValidPassword(password)) return null;
  return { email, password };
}

type BootstrapResult =
  | { kind: 'created'; user: UserView }
  | { kind: 'adminExists' }
  | { kind: 'emailTaken' };

/** One-shot: the advisory lock makes concurrent first-run requests serialize. */
export async function createFirstAdmin(credentials: Credentials): Promise<BootstrapResult> {
  const passwordHash = await hashPassword(credentials.password);
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${BOOTSTRAP_LOCK_KEY})`;
    const existing = await tx<{ id: string }[]>`
      SELECT id::text FROM users WHERE role = 'admin' LIMIT 1
    `;
    if (existing.length > 0) return { kind: 'adminExists' } as const;

    const inserted = await tx<UserRow[]>`
      INSERT INTO users (email, password_hash, role)
      VALUES (${credentials.email}, ${passwordHash}, 'admin')
      ON CONFLICT (email) DO NOTHING
      RETURNING id::text, email, role, active, created_at
    `;
    const row = inserted[0];
    return row === undefined
      ? ({ kind: 'emailTaken' } as const)
      : ({ kind: 'created', user: toUserView(row) } as const);
  });
}

const protectedAuthRoutes = new Elysia()
  .derive(async ({ headers, status: routeStatus }) => {
    const session = await resolveBearerSession(headers.authorization);
    if (session === null) throw routeStatus(401, { code: 'UNAUTHORIZED' });
    return { auth: session };
  })
  .get('/auth/me', async ({ auth, status: routeStatus }) => {
    const user = await loadUser(auth.userId);
    if (user === null || !user.active) throw routeStatus(401, { code: 'UNAUTHORIZED' });
    return user;
  })
  .post('/auth/logout', async ({ auth }) => {
    await sql`
      DELETE FROM sessions
      WHERE token_hash = ${auth.tokenHash} AND user_id = ${auth.userId}
    `;
    return { ok: true };
  });

export const authRoutes = new Elysia()
  .get('/auth/status', async () => ({ needsBootstrap: !(await adminExists()) }))
  .post('/auth/bootstrap', async ({ body, status: routeStatus }) => {
    const credentials = parseCredentials(body);
    if (credentials === null) return routeStatus(400, { code: 'INVALID_CREDENTIALS' });
    const result = await createFirstAdmin(credentials);
    if (result.kind === 'adminExists') return routeStatus(409, { code: 'ADMIN_EXISTS' });
    if (result.kind === 'emailTaken') return routeStatus(409, { code: 'EMAIL_TAKEN' });

    const token = await createSession(result.user.id);
    return { token, user: result.user };
  })
  .post('/auth/register', async ({ body, status: routeStatus }) => {
    if (await adminExists()) return routeStatus(403, { code: 'REGISTRATION_CLOSED' });
    const credentials = parseCredentials(body);
    if (credentials === null) return routeStatus(400, { code: 'INVALID_CREDENTIALS' });

    const passwordHash = await hashPassword(credentials.password);
    const users = await sql<{ id: string; created_at: Date }[]>`
      INSERT INTO users (email, password_hash)
      VALUES (${credentials.email}, ${passwordHash})
      ON CONFLICT (email) DO NOTHING
      RETURNING id::text, created_at
    `;
    const user = users[0];
    if (user === undefined) return routeStatus(409, { code: 'EMAIL_TAKEN' });

    const token = await createSession(user.id);
    const view: UserView = {
      id: user.id,
      email: credentials.email,
      role: 'user',
      active: true,
      createdAt: user.created_at.toISOString(),
    };
    return { token, user: view };
  })
  .post('/auth/login', async ({ body, status: routeStatus }) => {
    const credentials = parseCredentials(body);
    if (credentials === null) return routeStatus(400, { code: 'INVALID_CREDENTIALS' });

    const users = await sql<LoginRow[]>`
      SELECT id::text, email, role, active, created_at, password_hash
      FROM users WHERE email = ${credentials.email}
    `;
    const user = users[0];
    if (
      user === undefined ||
      !user.active ||
      !(await checkPassword(user.password_hash, credentials.password))
    ) {
      return routeStatus(401, { code: 'INVALID_CREDENTIALS' });
    }

    const token = await createSession(user.id);
    const view = toUserView(user);
    return { token, user: view };
  })
  .use(protectedAuthRoutes);
