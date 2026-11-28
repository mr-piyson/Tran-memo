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

  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, { ...init, headers });
  } catch {
    throw new SyncApiError(0, "NETWORK_ERROR", "Could not reach the sync server.");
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

export interface AuthResponse {
  token: string;
  userId: string;
}

interface AuthResponseRaw {
  token: string;
  userId?: string;
  user?: { id?: string };
}

function toAuthResponse(raw: AuthResponseRaw): AuthResponse {
  const userId = raw.userId ?? raw.user?.id;
  if (!userId) throw new SyncApiError(500, "INVALID_AUTH_RESPONSE", "Server did not return a user id.");
  return { token: raw.token, userId };
}

export async function register(
  baseUrl: string,
  email: string,
  password: string,
): Promise<AuthResponse> {
  const raw = await request<AuthResponseRaw>(baseUrl, "/auth/register", null, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return toAuthResponse(raw);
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
