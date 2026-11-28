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
}

export async function deleteSyncToken(): Promise<void> {
  requireTauri();
  await invoke("sync_delete_token");
}
