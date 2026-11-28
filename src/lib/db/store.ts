import { createBrowserStore } from "@/lib/db/browser-store";
import { isTauri } from "@/lib/db/shared";
import { createSqliteStore } from "@/lib/db/sqlite-store";
import type { LedgerStore } from "@/lib/db/types";

const DATABASE_URL = "sqlite:ledger.db";

let storePromise: Promise<LedgerStore> | undefined;

/** One store boundary; SQLite in Tauri, localStorage in the browser preview. */
export function getStore(): Promise<LedgerStore> {
  storePromise ??= (isTauri()
    ? import("@tauri-apps/plugin-sql").then(({ default: Database }) =>
        Database.load(DATABASE_URL).then(createSqliteStore),
      )
    : Promise.resolve(createBrowserStore())
  ).catch((error: unknown) => {
    storePromise = undefined;
    throw error;
  });
  return storePromise;
}

export { isTauri } from "@/lib/db/shared";
export { STORAGE_KEY } from "@/lib/db/browser-store";
export type * from "@/lib/db/types";
export { isSyncStore } from "@/lib/sync/types";
export type * from "@/lib/sync/types";
export type * from "@/lib/sync/protocol";
