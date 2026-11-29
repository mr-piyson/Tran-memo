import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useInvalidate } from "@/hooks/use-invalidate";
import { getStore, isSyncStore, isTauri, type SyncEvent, type SyncState, type SyncStore } from "@/lib/db/store";
import {
  bootstrapAdmin,
  checkHandshake,
  getAuthStatus,
  getVersion,
  login,
  logout,
  SyncApiError,
} from "@/lib/sync/api";
import { deleteSyncToken, getSyncToken, setSyncToken } from "@/lib/sync/credentials";
import { syncNow } from "@/lib/sync/worker";
import { cn } from "@/lib/utils";

interface Connection {
  serverUrl: string;
  needsBootstrap: boolean;
  apiVersion: number;
}

const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, "");

export function SyncSettings() {
  const [store, setStore] = useState<SyncStore | null>(null);
  const [state, setState] = useState<SyncState | null>(null);
  const [serverUrl, setServerUrl] = useState("");
  const [connection, setConnection] = useState<Connection | null>(null);
  const [credentialsOpen, setCredentialsOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [events, setEvents] = useState<SyncEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const invalidate = useInvalidate();

  const reload = useCallback(async () => {
    const current = await getStore();
    if (!isSyncStore(current)) return;
    const currentState = await current.getSyncState();
    setStore(current);
    setState(currentState);
    setServerUrl(currentState.serverUrl);
    setEvents(await current.listSyncEvents(true));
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
  const syncStore = store;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    setMessageError(false);
    try {
      await work();
      await reload();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause));
      setMessageError(true);
    } finally {
      setBusy(false);
    }
  }

  function checkConnection() {
    const url = normalizeUrl(serverUrl);
    if (!url) {
      setMessage("Enter the sync server URL first.");
      setMessageError(true);
      return;
    }
    setConnection(null);
    void run(async () => {
      const handshake = await getVersion(url, null);
      checkHandshake(handshake);
      const status = await getAuthStatus(url);
      setConnection({
        serverUrl: url,
        needsBootstrap: status.needsBootstrap,
        apiVersion: handshake.apiVersion,
      });
      setEmail("");
      setPassword("");
      setDialogError("");
      setCredentialsOpen(true);
      setMessage(
        status.needsBootstrap
          ? "Connected. Create the first admin to continue."
          : "Connected. Sign in to continue.",
      );
    });
  }

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!connection || busy) return;
    setBusy(true);
    setDialogError("");
    try {
      const result = connection.needsBootstrap
        ? await bootstrapAdmin(connection.serverUrl, email.trim().toLowerCase(), password)
        : await login(connection.serverUrl, email.trim().toLowerCase(), password);
      await setSyncToken(result.token);
      // Connection settings and user id live in SQLite; the session token stays
      // in the keychain and the password is never persisted.
      await syncStore.updateSyncState({
        serverUrl: connection.serverUrl,
        apiVersion: connection.apiVersion,
        userId: result.userId,
        status: "idle",
        blockedReason: null,
      });
      await invalidate();
      setCredentialsOpen(false);
      setPassword("");
      setMessage(connection.needsBootstrap ? "Admin created and signed in." : "Signed in.");
      await reload();
    } catch (cause) {
      if (cause instanceof SyncApiError && cause.code === "ADMIN_EXISTS") {
        setConnection({ ...connection, needsBootstrap: false });
        setDialogError("An admin already exists. Sign in instead.");
      } else {
        setDialogError(cause instanceof Error ? cause.message : String(cause));
      }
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
          disabled={busy}
          onChange={(event) => {
            setServerUrl(event.target.value);
            setConnection(null);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || !serverUrl} onClick={checkConnection}>
            Check connection
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const token = await getSyncToken();
                const url = normalizeUrl(serverUrl || state?.serverUrl || "");
                if (token && url) await logout(url, token).catch(() => undefined);
                await deleteSyncToken();
                await syncStore.updateSyncState({ userId: null });
                setMessage("Signed out.");
              })
            }
          >
            Sign out
          </Button>
          <Button
            size="sm"
            disabled={busy || !state?.userId}
            onClick={() => void run(async () => { await syncNow(syncStore); })}
          >
            Sync now
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {connection
            ? `Connected · ${connection.needsBootstrap ? "first admin required" : "ready to sign in"}`
            : "Check the connection before signing in. Data stays on this device until you do."}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {state?.status === "blocked"
            ? `Blocked: ${state.blockedReason ?? "Incompatible sync version"}`
            : state?.status === "error"
              ? `Error: ${state.blockedReason ?? "Sync failed"}`
              : state?.userId
                ? `Signed in · ${state.status} · last pull ${state.lastPullAt ? new Date(state.lastPullAt).toLocaleString() : "never"}`
                : "Not signed in."}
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
              onClick={() => void run(async () => { await syncStore.markSyncEventsSeen(events.map((event) => event.id)); })}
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

      {message && (
        <p className={cn("text-xs", messageError ? "text-danger" : "text-muted-foreground")}>
          {message}
        </p>
      )}

      <Dialog
        open={credentialsOpen}
        onOpenChange={(open) => {
          setCredentialsOpen(open);
          if (!open) {
            setEmail("");
            setPassword("");
            setDialogError("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{connection?.needsBootstrap ? "Create admin" : "Sign in"}</DialogTitle>
            <DialogDescription>
              {connection?.needsBootstrap
                ? "The first account becomes this server's admin and can create every later account."
                : "Use an account created by an admin on this sync server."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void submitCredentials(event)} className="flex flex-col gap-3">
            <Field>
              <FieldLabel htmlFor="sync-email">Email</FieldLabel>
              <Input
                id="sync-email"
                type="email"
                inputMode="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="sync-password">Password</FieldLabel>
              <Input
                id="sync-password"
                type="password"
                autoComplete={connection?.needsBootstrap ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                minLength={8}
                required
              />
            </Field>
            {dialogError && <p className="text-xs text-danger">{dialogError}</p>}
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={busy || !email || password.length < 8}>
                {busy ? "Saving…" : connection?.needsBootstrap ? "Create admin" : "Sign in"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
