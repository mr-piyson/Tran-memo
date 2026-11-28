import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { Options as Argon2Options } from '@node-rs/argon2';
import { Elysia, status } from 'elysia';
import { sql } from './db';
import { parseBearerToken } from './ws';

const ARGON2ID = 2 as NonNullable<Argon2Options['algorithm']>;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

export interface SessionIdentity {
  userId: string;
  tokenHash: string;
}

export interface UserView {
  id: string;
  email: string;
  createdAt: string;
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

export async function resolveSessionByToken(token: string): Promise<SessionIdentity | null> {
  const tokenHash = hashSessionToken(token);
  const rows = await sql<{ user_id: string }[]>`
    SELECT s.user_id::text AS user_id
    FROM sessions s
    WHERE s.token_hash = ${tokenHash}
      AND (s.expires_at IS NULL OR s.expires_at > now())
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
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await sql`
    INSERT INTO sessions (user_id, token_hash, expires_at)
    VALUES (${userId}, ${hashSessionToken(token)}, ${expiresAt})
  `;
  return token;
}

interface Credentials {
  email: string;
  password: string;
}

function parseCredentials(body: unknown): Credentials | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  if (!EMAIL_RE.test(email)) return null;
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return null;
  }
  return { email, password };
}

const protectedAuthRoutes = new Elysia()
  .derive(async ({ headers, status: routeStatus }) => {
    const session = await resolveBearerSession(headers.authorization);
    if (session === null) throw routeStatus(401, { code: 'UNAUTHORIZED' });
    return { auth: session };
  })
  .get('/auth/me', async ({ auth }) => {
    const rows = await sql<{ id: string; email: string; created_at: Date }[]>`
      SELECT id::text, email, created_at FROM users WHERE id = ${auth.userId}
    `;
    const user = rows[0];
    if (user === undefined) throw status(401, { code: 'UNAUTHORIZED' });
    const view: UserView = {
      id: user.id,
      email: user.email,
      createdAt: user.created_at.toISOString(),
    };
    return view;
  })
  .post('/auth/logout', async ({ auth }) => {
    await sql`
      DELETE FROM sessions
      WHERE token_hash = ${auth.tokenHash} AND user_id = ${auth.userId}
    `;
    return { ok: true };
  });

export const authRoutes = new Elysia()
  .post('/auth/register', async ({ body, status: routeStatus }) => {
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
      createdAt: user.created_at.toISOString(),
    };
    return { token, user: view };
  })
  .post('/auth/login', async ({ body, status: routeStatus }) => {
    const credentials = parseCredentials(body);
    if (credentials === null) return routeStatus(400, { code: 'INVALID_CREDENTIALS' });

    const users = await sql<{ id: string; email: string; password_hash: string }[]>`
      SELECT id::text, email, password_hash FROM users WHERE email = ${credentials.email}
    `;
    const user = users[0];
    if (user === undefined || !(await checkPassword(user.password_hash, credentials.password))) {
      return routeStatus(401, { code: 'INVALID_CREDENTIALS' });
    }

    const token = await createSession(user.id);
    const view: UserView = {
      id: user.id,
      email: user.email,
      createdAt: new Date().toISOString(),
    };
    return { token, user: view };
  })
  .use(protectedAuthRoutes);
