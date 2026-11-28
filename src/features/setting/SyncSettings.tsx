import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getStore, isSyncStore, isTauri, type SyncEvent, type SyncState, type SyncStore, type TrashedRow } from "@/lib/db/store";
import { login, logout, register } from "@/lib/sync/api";
import { deleteSyncToken, getSyncToken, setSyncToken } from "@/lib/sync/credentials";
import { syncNow } from "@/lib/sync/worker";

const LABELS: Record<TrashedRow["entityType"], string> = {
  entities: "Entity",
  invoices: "Invoice",
  invoice_lines: "Line",
  categories: "Category",
};

function describe(row: TrashedRow): string {
  const name = row.payload.name ?? row.payload.description ?? row.payload.code ?? row.publicId;
  return `${LABELS[row.entityType]} · ${String(name)}`;
}

export function SyncSettings() {
  const [store, setStore] = useState<SyncStore | null>(null);
  const [state, setState] = useState<SyncState | null>(null);
  const [serverUrl, setServerUrl] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [createAccount, setCreateAccount] = useState(false);
  const [events, setEvents] = useState<SyncEvent[]>([]);
  const [trash, setTrash] = useState<TrashedRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const reload = useCallback(async () => {
    const current = await getStore();
    if (!isSyncStore(current)) return;
    const currentState = await current.getSyncState();
    setStore(current);
    setState(currentState);
    setServerUrl(currentState.serverUrl);
    setEvents(await current.listSyncEvents(true));
    setTrash(await current.listTrashed());
  }, []);

  useEffect(() => {
    void reload().catch((cause: unknown) =>
      setMessage(cause instanceof Error ? cause.message : String(cause)),
    );
  }, [reload]);

  if (!isTauri()) {
    return <p className="text-xs text-muted-foreground">Sync is available in the desktop and mobile app.</p>;
  }
  if (!store) return <p className="text-xs text-muted-foreground">Sync is unavailable on this device.</p>;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await work();
      await reload();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <CardContent className="flex flex-col gap-2">
        <label className="text-xs font-medium" htmlFor="sync-url">Sync server URL</label>
        <Input
          id="sync-url"
          value={serverUrl}
          placeholder="https://sync.example.com"
          onChange={(event) => setServerUrl(event.target.value)}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            aria-label="Email"
            type="email"
            value={email}
            placeholder="you@example.com"
            onChange={(event) => setEmail(event.target.value)}
          />
          <Input
            aria-label="Password"
            type="password"
            value={password}
            placeholder="Password"
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={busy || !serverUrl || !email || !password}
            onClick={() =>
              void run(async () => {
                await store?.updateSyncState({ serverUrl });
                const result = createAccount
                  ? await register(serverUrl, email, password)
                  : await login(serverUrl, email, password);
                await setSyncToken(result.token);
                await store?.updateSyncState({ userId: result.userId, serverUrl });
                setPassword("");
                setMessage(createAccount ? "Account created and signed in." : "Signed in.");
              })
            }
          >
            {createAccount ? "Create account" : "Sign in"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => setCreateAccount((value) => !value)}
          >
            {createAccount ? "Switch to sign in" : "Switch to sign up"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const token = await getSyncToken();
                const url = serverUrl || state?.serverUrl;
                if (token && url) await logout(url, token).catch(() => undefined);
                await deleteSyncToken();
                await store?.updateSyncState({ userId: null });
                setMessage("Signed out.");
              })
            }
          >
            Sign out
          </Button>
          <Button
            size="sm"
            disabled={busy || !state?.userId}
            onClick={() => void run(async () => { await syncNow(store ?? undefined); })}
          >
            Sync now
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {state?.status === "blocked"
            ? `Blocked: ${state.blockedReason ?? "Incompatible sync version"}`
            : state?.status === "error"
              ? `Error: ${state.blockedReason ?? "Sync failed"}`
              : state?.userId
                ? `Signed in · ${state.status} · last pull ${state.lastPullAt ? new Date(state.lastPullAt).toLocaleString() : "never"}`
                : "Not signed in. Data stays on this device."}
        </p>
      </CardContent>

      <CardContent className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium">Remote updates</span>
          {events.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void run(async () => { await store?.markSyncEventsSeen(events.map((event) => event.id)); })}
            >
              Mark all read
            </Button>
          )}
        </div>
        {events.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Nothing new.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border text-[11px]">
            {events.slice(0, 20).map((event) => (
              <li key={event.id} className="py-1.5">
                {event.summary} <span className="text-muted-foreground">· seq {event.serverSeq}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <CardContent className="flex flex-col gap-2">
        <span className="text-xs font-medium">Trash</span>
        {trash.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Nothing in the trash.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border text-[11px]">
            {trash.map((row) => (
              <li key={`${row.entityType}:${row.publicId}`} className="flex items-center justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">
                  {describe(row)}
                  {row.deletedAt && (
                    <span className="text-muted-foreground"> · {new Date(row.deletedAt).toLocaleDateString()}</span>
                  )}
                </span>
                {row.deletedGroupId && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        if (row.deletedGroupId) await store?.restoreDeletedGroup(row.deletedGroupId);
                      })
                    }
                  >
                    Restore
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {message && <p className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}
