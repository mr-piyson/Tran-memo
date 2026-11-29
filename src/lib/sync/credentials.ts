import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/db/store";

function requireTauri() {
  if (!isTauri()) throw new Error("Sync is only available in the Tauri app.");
}

/** Session tokens live in the OS keychain, never in SQLite or localStorage. */
export async function getSyncToken(): Promise<string | null> {
  requireTauri();
  return invoke<string | null>("sync_get_token");
}

export async function setSyncToken(token: string): Promise<void> {
  requireTauri();
  await invoke("sync_set_token", { token });
  // A keyring without a native backend can accept the write and still lose the
  // value, so fail loudly here instead of claiming a session that sync cannot use.
  if ((await getSyncToken()) !== token) {
    throw new Error("The session token could not be saved securely on this device.");
  }
}

export async function deleteSyncToken(): Promise<void> {
  requireTauri();
  await invoke("sync_delete_token");
}
