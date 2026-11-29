import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ShieldCheckIcon } from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import { headerClass, headerSubClass, headerTitleClass } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthStatus } from "@/hooks/use-auth-status";
import { useInvalidate } from "@/hooks/use-invalidate";
import { getStore, isSyncStore, isTauri } from "@/lib/db/store";
import { bootstrapAdmin, SyncApiError } from "@/lib/sync/api";
import { setSyncToken } from "@/lib/sync/credentials";
import { cn } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** One-time, routed setup screen. The server also refuses repeat bootstrap. */
export default function AdminSetupPanel() {
  const navigate = useNavigate();
  const { data: auth, isLoading } = useAuthStatus();
  const invalidate = useInvalidate();
  const [serverUrl, setServerUrl] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (auth?.serverUrl) setServerUrl((current) => (current ? current : auth.serverUrl ?? ""));
  }, [auth?.serverUrl]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const url = serverUrl.trim().replace(/\/$/, "");
    if (!url || !EMAIL_RE.test(email.trim()) || password.length < 8) {
      setMessage("Enter the server URL, a valid email and a password of at least 8 characters.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await bootstrapAdmin(url, email.trim().toLowerCase(), password);
      await setSyncToken(result.token);
      const store = await getStore();
      if (isSyncStore(store)) {
        await store.updateSyncState({ serverUrl: url, userId: result.userId });
      }
      await invalidate();
      setPassword("");
      void navigate({ to: "/" });
    } catch (cause) {
      if (cause instanceof SyncApiError && cause.code === "ADMIN_EXISTS") {
        await invalidate();
        setMessage("An admin already exists. Opening sign in…");
        void navigate({ to: "/" });
        return;
      }
      setMessage(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  if (!isTauri()) {
    return (
      <section className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">
        Admin setup is available in the installed app.
      </section>
    );
  }

  if (isLoading) {
    return (
      <section className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">
        Checking sync server…
      </section>
    );
  }

  if (auth?.serverUrl && !auth.needsBootstrap) {
    return (
      <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <div className={headerClass}>
          <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={() => void navigate({ to: "/" })}>
            <BackIcon />
          </Button>
          <div className={cn(headerTitleClass, "truncate")}>Admin already set up</div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-sm text-muted-foreground">
          <ShieldCheckIcon className="size-10 text-primary" strokeWidth={1.5} />
          <p>This screen is only available before the first admin account exists.</p>
          <Button variant="outline" onClick={() => void navigate({ to: "/" })}>
            Go to app
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className={headerClass}>
        <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={() => void navigate({ to: "/" })}>
          <BackIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={cn(headerTitleClass, "truncate")}>Create admin</div>
          <div className={cn(headerSubClass, "hidden truncate sm:block")}>
            One-time setup for this sync server
          </div>
        </div>
      </div>

      <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-2">
          <div className="mx-auto flex w-full max-w-sm flex-col gap-2 pb-2">
            <div className="rounded-[10px] bg-panel p-3 text-xs text-muted-foreground">
              The first account becomes the server admin. After this, new accounts are created by
              an admin and public sign-up is closed.
            </div>
            <div className="flex flex-col gap-2 rounded-[10px] bg-panel p-2">
              <label htmlFor="setup-url" className="flex h-[42px] items-center gap-2 rounded-[10px] border-2 border-input bg-secondary px-2.5">
                <span className="sr-only">Sync server URL</span>
                <Input
                  id="setup-url"
                  aria-label="Sync server URL"
                  value={serverUrl}
                  onChange={(event) => setServerUrl(event.target.value)}
                  placeholder="https://sync.example.com"
                  className="h-auto min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] shadow-none ring-0 focus-visible:ring-0 dark:bg-transparent"
                />
              </label>
              <label htmlFor="setup-email" className="flex h-[42px] items-center gap-2 rounded-[10px] border-2 border-input bg-secondary px-2.5">
                <span className="sr-only">Email</span>
                <Input
                  id="setup-email"
                  aria-label="Email"
                  type="email"
                  inputMode="email"
                  maxLength={120}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="h-auto min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] shadow-none ring-0 focus-visible:ring-0 dark:bg-transparent"
                />
              </label>
              <label htmlFor="setup-password" className="flex h-[42px] items-center gap-2 rounded-[10px] border-2 border-input bg-secondary px-2.5">
                <span className="sr-only">Password</span>
                <Input
                  id="setup-password"
                  aria-label="Password"
                  type="password"
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  className="h-auto min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] shadow-none ring-0 focus-visible:ring-0 dark:bg-transparent"
                />
              </label>
            </div>
            {message && <p className="px-1 text-xs text-danger">{message}</p>}
          </div>
        </div>

        <div className="mx-auto mb-4 flex w-full max-w-sm shrink-0 gap-2 px-2 pb-[var(--safe-area-inset-bottom)]">
          <Button
            type="submit"
            className="h-9 flex-1 rounded-[10px] border-2 border-primary-hover bg-primary-hover text-sm text-primary-foreground"
            disabled={busy || !serverUrl || !email || password.length < 8}
          >
            {busy ? "Creating…" : "Create admin"}
          </Button>
        </div>
      </form>
    </section>
  );
}
