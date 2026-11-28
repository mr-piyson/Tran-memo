/** Sync contract shared by the Tauri client and the Elysia server. */

export const SYNC_PROTOCOL = "tran-ledger-sync";
export const SYNC_API_VERSION = 1;
export const CLIENT_SCHEMA_VERSION = 8;

export type SyncEntityType = "entities" | "invoices" | "invoice_lines" | "categories";
export type SyncOperation = "upsert" | "delete" | "restore";

export const SYNC_ENTITY_TYPES: readonly SyncEntityType[] = [
  "entities",
  "invoices",
  "invoice_lines",
  "categories",
];

export interface SyncMutation {
  id: string;
  entityType: SyncEntityType;
  recordPublicId: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  hlc: string;
  deviceId: string;
}

export interface SyncChange {
  seq: number;
  entityType: SyncEntityType;
  recordPublicId: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  hlc: string;
  deviceId: string;
}

export interface SyncHandshake {
  protocol: string;
  apiVersion: number;
  minApiVersion: number;
  maxApiVersion: number;
  serverSchemaVersion: number;
}

export function syncHeaders(): Record<string, string> {
  return {
    "X-Sync-Protocol": SYNC_PROTOCOL,
    "X-Sync-Api-Version": String(SYNC_API_VERSION),
    "X-Client-Schema-Version": String(CLIENT_SCHEMA_VERSION),
  };
}

export function handshakeCompatible(handshake: SyncHandshake): boolean {
  return (
    handshake.protocol === SYNC_PROTOCOL &&
    handshake.apiVersion === SYNC_API_VERSION &&
    handshake.minApiVersion <= SYNC_API_VERSION &&
    handshake.maxApiVersion >= SYNC_API_VERSION &&
    handshake.serverSchemaVersion === CLIENT_SCHEMA_VERSION
  );
}
