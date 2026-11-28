import type { LedgerStore } from "@/lib/db/types";
import type { SyncChange, SyncEntityType, SyncMutation, SyncOperation } from "@/lib/sync/protocol";

export type SyncStatus = "idle" | "syncing" | "blocked" | "error";

export interface SyncState {
  deviceId: string;
  userId: string | null;
  serverUrl: string;
  lastPullSeq: number;
  lastPushAt: string | null;
  lastPullAt: string | null;
  status: SyncStatus;
  blockedReason: string | null;
  apiVersion: number | null;
}

export interface SyncEvent {
  id: string;
  serverSeq: number;
  entityType: SyncEntityType;
  recordPublicId: string;
  operation: SyncOperation;
  summary: string;
  payload: Record<string, unknown>;
  receivedAt: string;
  seenAt: string | null;
}

export interface TrashedRow {
  entityType: SyncEntityType;
  publicId: string;
  deletedAt: string;
  deletedGroupId: string | null;
  payload: Record<string, unknown>;
}

export interface OutboxRow extends SyncMutation {
  createdAt: string;
  attempts: number;
  lastError: string | null;
}

/** Implemented by the SQLite store only; the browser preview has no sync. */
export interface SyncStore extends LedgerStore {
  listTrashed(entityType?: SyncEntityType): Promise<TrashedRow[]>;
  restoreDeletedGroup(deletedGroupId: string): Promise<void>;
  restoreTrashedRow(entityType: SyncEntityType, publicId: string): Promise<void>;
  listSyncEvents(unreadOnly?: boolean): Promise<SyncEvent[]>;
  markSyncEventsSeen(ids: string[]): Promise<void>;
  getSyncState(): Promise<SyncState>;
  updateSyncState(patch: Partial<SyncState>): Promise<void>;
  getOutbox(): Promise<OutboxRow[]>;
  clearOutboxIds(ids: string[]): Promise<void>;
  recordOutboxFailure(ids: string[], error: string): Promise<void>;
  applyRemoteChanges(changes: SyncChange[]): Promise<void>;
}

export function isSyncStore(store: LedgerStore): store is SyncStore {
  return "applyRemoteChanges" in store;
}
