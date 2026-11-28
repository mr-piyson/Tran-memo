import { getStore } from "@/lib/db/store";
import {
  checkHandshake,
  getVersion,
  pullChanges,
  pushMutations,
  SyncApiError,
  toSyncChange,
} from "@/lib/sync/api";
import { getSyncToken } from "@/lib/sync/credentials";
import { SYNC_API_VERSION } from "@/lib/sync/protocol";
import { isSyncStore, type SyncStore } from "@/lib/sync/types";

export interface SyncSummary {
  pushed: number;
  pulled: number;
  blocked: boolean;
}

async function withStore<T>(
  override: SyncStore | undefined,
  work: (store: SyncStore) => Promise<T>,
): Promise<T> {
  if (override) return work(override);
  const store = await getStore();
  if (!isSyncStore(store)) throw new Error("This build does not support sync.");
  return work(store);
}

/** Push pending mutations, then pull every remote change in seq order. */
export async function syncNow(
  storeOverride?: SyncStore,
  options: { serverUrl?: string; token?: string } = {},
): Promise<SyncSummary> {
  return withStore(storeOverride, async (store) => {
    const state = await store.getSyncState();
    const serverUrl = options.serverUrl || state.serverUrl;
    if (!serverUrl) throw new Error("Set a sync server URL first.");
    const token = options.token ?? (await getSyncToken());
    if (!token) throw new Error("Sign in before syncing.");

    await store.updateSyncState({ status: "syncing", blockedReason: null });
    let pendingPushIds: string[] = [];

    try {
      checkHandshake(await getVersion(serverUrl, token));

      let pushed = 0;
      const outbox = await store.getOutbox();
      for (let index = 0; index < outbox.length; index += 50) {
        const batch = outbox.slice(index, index + 50);
        pendingPushIds = batch.map((item) => item.id);
        const response = await pushMutations(
          serverUrl,
          token,
          batch.map((item) => ({
            id: item.id,
            entityType: item.entityType,
            recordPublicId: item.recordPublicId,
            operation: item.operation,
            payload: item.payload,
            hlc: item.hlc,
            deviceId: item.deviceId,
          })),
        );
        await store.clearOutboxIds(response.accepted);
        pendingPushIds = [];
        pushed += response.accepted.length;
        if (response.authoritative.length > 0) {
          await store.applyRemoteChanges(response.authoritative.map(toSyncChange));
        }
      }
      await store.updateSyncState({ lastPushAt: new Date().toISOString() });

      let cursor = state.lastPullSeq;
      let pulled = 0;
      for (let page = 0; page < 20; page += 1) {
        const response = await pullChanges(serverUrl, token, cursor, state.deviceId);
        if (response.changes.length > 0) {
          await store.applyRemoteChanges(response.changes);
          pulled += response.changes.length;
        }
        cursor = response.cursor;
        await store.updateSyncState({ lastPullSeq: cursor });
        if (!response.hasMore) break;
      }
      await store.updateSyncState({
        status: "idle",
        blockedReason: null,
        lastPullAt: new Date().toISOString(),
        apiVersion: SYNC_API_VERSION,
      });
      return { pushed, pulled, blocked: false };
    } catch (error) {
      const blocked = error instanceof SyncApiError && error.status === 426;
      const reason = error instanceof Error ? error.message : String(error);
      if (pendingPushIds.length > 0) {
        await store.recordOutboxFailure(pendingPushIds, reason).catch(() => undefined);
      }
      await store.updateSyncState({
        status: blocked ? "blocked" : "error",
        blockedReason: reason,
      });
      throw error;
    }
  });
}
