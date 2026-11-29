import {
  handshakeCompatible,
  syncHeaders,
  type SyncChange,
  type SyncEntityType,
  type SyncHandshake,
  type SyncMutation,
  type SyncOperation,
} from "@/lib/sync/protocol";

export class SyncApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "SyncApiError";
    this.status = status;
    this.code = code;
  }
}

/** A dead IP otherwise leaves fetch pending forever and the UI stuck loading. */
export const SYNC_REQUEST_TIMEOUT_MS = 10_000;

async function request<T>(
  baseUrl: string,
  path: string,
  token: string | null,
  init: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...syncHeaders(),
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SYNC_REQUEST_TIMEOUT_MS);
  if (init.signal) {
    init.signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch {
    throw timedOut
      ? new SyncApiError(0, "TIMEOUT", "Sync server did not respond in time. Check the URL.")
      : new SyncApiError(0, "NETWORK_ERROR", "Could not reach the sync server.");
  } finally {
    clearTimeout(timeout);
  }

  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = body as { code?: unknown; error?: unknown; message?: unknown };
    const code =
      typeof error.code === "string"
        ? error.code
        : response.status === 426
          ? "API_VERSION_MISMATCH"
          : `HTTP_${response.status}`;
    const message =
      typeof error.message === "string"
        ? error.message
        : typeof error.error === "string"
          ? error.error
          : `Sync request failed (${response.status}).`;
    throw new SyncApiError(response.status, code, message);
  }
  return body as T;
}

export function checkHandshake(handshake: SyncHandshake): void {
  if (!handshakeCompatible(handshake)) {
    throw new SyncApiError(
      426,
      "API_VERSION_MISMATCH",
      "This app and the sync server use different sync versions. Update the app.",
    );
  }
}

export function getVersion(baseUrl: string, token: string | null): Promise<SyncHandshake> {
  return request<SyncHandshake>(baseUrl, "/sync/version", token);
}

export interface AuthoritativeRow {
  mutationId: string;
  entityType: SyncEntityType;
  recordPublicId: string;
  payload: Record<string, unknown>;
  hlc: string;
  deviceId: string;
}

export interface PushResponse {
  accepted: string[];
  serverSeq: number;
  authoritative: AuthoritativeRow[];
}

export function pushMutations(
  baseUrl: string,
  token: string,
  mutations: SyncMutation[],
): Promise<PushResponse> {
  return request<PushResponse>(baseUrl, "/sync/push", token, {
    method: "POST",
    body: JSON.stringify({ mutations }),
  });
}

export interface PullResponse {
  changes: SyncChange[];
  cursor: number;
  hasMore: boolean;
}

export function pullChanges(
  baseUrl: string,
  token: string,
  since: number,
  deviceId: string,
): Promise<PullResponse> {
  const query = new URLSearchParams({ since: String(since), deviceId });
  return request<PullResponse>(baseUrl, `/sync/pull?${query.toString()}`, token);
}

export type AccountRole = "user" | "admin";

export interface AuthResponse {
  token: string;
  userId: string;
  role: AccountRole;
  active: boolean;
}

interface AuthResponseRaw {
  token: string;
  userId?: string;
  user?: { id?: string; role?: string; active?: boolean };
}

function toAuthResponse(raw: AuthResponseRaw): AuthResponse {
  const userId = raw.userId ?? raw.user?.id;
  if (!userId) throw new SyncApiError(500, "INVALID_AUTH_RESPONSE", "Server did not return a user id.");
  return {
    token: raw.token,
    userId,
    role: raw.user?.role === "admin" ? "admin" : "user",
    active: raw.user?.active ?? true,
  };
}

export interface AuthStatus {
  needsBootstrap: boolean;
}

/** Public, anonymous probe used to decide whether to open the setup panel. */
export function getAuthStatus(baseUrl: string): Promise<AuthStatus> {
  return request<AuthStatus>(baseUrl, "/auth/status", null);
}

export function bootstrapAdmin(
  baseUrl: string,
  email: string,
  password: string,
): Promise<AuthResponse> {
  return request<AuthResponseRaw>(baseUrl, "/auth/bootstrap", null, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  }).then(toAuthResponse);
}

export interface Me {
  id: string;
  email: string;
  role: AccountRole;
  active: boolean;
  createdAt: string;
}

export function getMe(baseUrl: string, token: string): Promise<Me> {
  return request<Me>(baseUrl, "/auth/me", token);
}

export async function login(baseUrl: string, email: string, password: string): Promise<AuthResponse> {
  const raw = await request<AuthResponseRaw>(baseUrl, "/auth/login", null, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return toAuthResponse(raw);
}

export async function logout(baseUrl: string, token: string): Promise<void> {
  await request<{ ok: boolean }>(baseUrl, "/auth/logout", token, { method: "POST" });
}

export interface Account {
  id: string;
  email: string;
  role: AccountRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AccountList {
  accounts: Account[];
  total: number;
}

export function listAccounts(
  baseUrl: string,
  token: string,
  limit = 50,
  offset = 0,
): Promise<AccountList> {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  return request<AccountList>(baseUrl, `/admin/accounts?${query.toString()}`, token);
}

export function getAccount(baseUrl: string, token: string, id: string): Promise<Account> {
  return request<Account>(baseUrl, `/admin/accounts/${encodeURIComponent(id)}`, token);
}

export interface NewAccount {
  email: string;
  password: string;
  role?: AccountRole;
}

export function createAccount(
  baseUrl: string,
  token: string,
  input: NewAccount,
): Promise<Account> {
  return request<Account>(baseUrl, "/admin/accounts", token, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface AccountPatch {
  email?: string;
  password?: string;
  role?: AccountRole;
  active?: boolean;
}

export function updateAccount(
  baseUrl: string,
  token: string,
  id: string,
  patch: AccountPatch,
): Promise<Account> {
  return request<Account>(baseUrl, `/admin/accounts/${encodeURIComponent(id)}`, token, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function disableAccount(baseUrl: string, token: string, id: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(baseUrl, `/admin/accounts/${encodeURIComponent(id)}`, token, {
    method: "DELETE",
  });
}

export function toSyncChange(row: AuthoritativeRow): SyncChange {
  return {
    seq: 0,
    entityType: row.entityType,
    recordPublicId: row.recordPublicId,
    operation: "upsert" as SyncOperation,
    payload: row.payload,
    hlc: row.hlc,
    deviceId: row.deviceId,
  };
}
