export const PROTOCOL = 'tran-ledger-sync' as const;
export const API_VERSION = 1 as const;
export const CLIENT_SCHEMA_VERSION = 8 as const;
export const MIN_API_VERSION = 1 as const;
export const MAX_API_VERSION = 1 as const;

export const HEADER_PROTOCOL = 'x-sync-protocol' as const;
export const HEADER_API_VERSION = 'x-sync-api-version' as const;
export const HEADER_CLIENT_SCHEMA_VERSION = 'x-client-schema-version' as const;

export type HeaderBag = Readonly<Record<string, string | string[] | undefined>>;

export type SyncHeaderFailure =
  | {
      ok: false;
      status: 400;
      body: { code: 'MISSING_SYNC_HEADER'; header: string };
    }
  | {
      ok: false;
      status: 426;
      body: {
        code: 'API_VERSION_MISMATCH';
        expected: string | number;
        received: string | null;
      };
    };

export type SyncHeaderCheck = { ok: true } | SyncHeaderFailure;

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function getHeader(headers: HeaderBag, name: string): string | undefined {
  const direct = firstHeaderValue(headers[name]);
  if (direct !== undefined) return direct;
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return firstHeaderValue(value);
  }
  return undefined;
}

function missing(name: string): SyncHeaderFailure {
  return {
    ok: false,
    status: 400,
    body: { code: 'MISSING_SYNC_HEADER', header: name },
  };
}

function mismatch(expected: string | number, received: string | null): SyncHeaderFailure {
  return {
    ok: false,
    status: 426,
    body: { code: 'API_VERSION_MISMATCH', expected, received },
  };
}

/**
 * Protocol/API gate applied to authenticated sync endpoints.
 * The client schema header is required, but only the API version itself is
 * gated for exact equality in Phase 1.
 */
export function checkSyncHeaders(headers: HeaderBag): SyncHeaderCheck {
  const protocol = getHeader(headers, HEADER_PROTOCOL);
  if (protocol === undefined || protocol === '') return missing(HEADER_PROTOCOL);
  if (protocol !== PROTOCOL) return mismatch(PROTOCOL, protocol);

  const apiVersion = getHeader(headers, HEADER_API_VERSION);
  if (apiVersion === undefined || apiVersion === '') return missing(HEADER_API_VERSION);
  if (apiVersion !== String(API_VERSION)) return mismatch(API_VERSION, apiVersion);

  const clientSchemaVersion = getHeader(headers, HEADER_CLIENT_SCHEMA_VERSION);
  if (clientSchemaVersion === undefined || clientSchemaVersion === '') {
    return missing(HEADER_CLIENT_SCHEMA_VERSION);
  }

  return { ok: true };
}

export function syncVersionResponse() {
  return {
    protocol: PROTOCOL,
    apiVersion: API_VERSION,
    minApiVersion: MIN_API_VERSION,
    maxApiVersion: MAX_API_VERSION,
    serverSchemaVersion: CLIENT_SCHEMA_VERSION,
  };
}
