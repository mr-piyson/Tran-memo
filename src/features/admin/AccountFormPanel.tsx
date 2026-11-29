import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import { headerClass, headerTitleClass } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAccount, useCreateAccount, useUpdateAccount } from "@/hooks/use-accounts";
import type { AccountRole } from "@/lib/sync/api";
import { cn } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AccountFormPanel() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const params = useParams({ strict: false }) as { accountId?: string };
  const isNew = pathname === "/admin/accounts/new";
  const accountId = isNew ? null : (params.accountId ?? null);
  const { data: account, isLoading } = useAccount(accountId);
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AccountRole>("user");
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!account) return;
    setEmail(account.email);
    setRole(account.role);
    setActive(account.active);
  }, [account]);

  const back = () => void navigate({ to: "/admin/accounts" });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || accountId === null && !isNew) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setMessage("Enter a valid email address.");
      return;
    }
    if (isNew && password.length < 8) {
      setMessage("Password must be at least 8 characters.");
      return;
    }
    if (!isNew && password !== "" && password.length < 8) {
      setMessage("New password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (isNew) {
        await createAccount.mutateAsync({ email: cleanEmail, password, role });
      } else if (accountId !== null) {
        await updateAccount.mutateAsync({
          id: accountId,
          patch: {
            email: cleanEmail,
            role,
            active,
            ...(password ? { password } : {}),
          },
        });
      }
      back();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  if (!isNew && isLoading) {
    return (
      <section className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">
        Loading account…
      </section>
    );
  }

  if (!isNew && !account) {
    return (
      <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <div className={headerClass}>
          <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={back}>
            <BackIcon />
          </Button>
          <div className={cn(headerTitleClass, "truncate")}>Account not found</div>
        </div>
      </section>
    );
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className={headerClass}>
        <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={back}>
          <BackIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={cn(headerTitleClass, "truncate")}>
            {isNew ? "New account" : "Edit account"}
          </div>
        </div>
      </div>

      <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-2">
          <div className="mx-auto flex w-full max-w-sm flex-col gap-2 pb-2">
            <div className="flex flex-col gap-2 rounded-[10px] bg-panel p-2">
              <label htmlFor="account-email" className="flex h-[42px] items-center gap-2 rounded-[10px] border-2 border-input bg-secondary px-2.5">
                <span className="sr-only">Email</span>
                <Input
                  id="account-email"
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
              <label htmlFor="account-password" className="flex h-[42px] items-center gap-2 rounded-[10px] border-2 border-input bg-secondary px-2.5">
                <span className="sr-only">
                  {isNew ? "Password" : "New password (optional)"}
                </span>
                <Input
                  id="account-password"
                  aria-label={isNew ? "Password" : "New password (optional)"}
                  type="password"
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={isNew ? "At least 8 characters" : "Leave blank to keep"}
                  className="h-auto min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] shadow-none ring-0 focus-visible:ring-0 dark:bg-transparent"
                />
              </label>
              <div className="flex h-[42px] items-center justify-between gap-2 rounded-[10px] border-2 border-input bg-secondary px-2.5">
                <span className="text-sm text-muted-foreground">Role</span>
                <Select value={role} onValueChange={(value) => value && setRole(value as AccountRole)}>
                  <SelectTrigger aria-label="Role" className="h-8 w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectGroup>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              {!isNew && (
                <label htmlFor="account-active" className="flex h-[42px] items-center justify-between gap-2 rounded-[10px] border-2 border-input bg-secondary px-2.5">
                  <span className="text-sm text-muted-foreground">Active</span>
                  <input
                    id="account-active"
                    aria-label="Active"
                    type="checkbox"
                    checked={active}
                    onChange={(event) => setActive(event.target.checked)}
                    className="size-4 accent-primary"
                  />
                </label>
              )}
            </div>
            {message && <p className="px-1 text-xs text-danger">{message}</p>}
          </div>
        </div>

        <div className="mx-auto mb-4 flex w-full max-w-sm shrink-0 gap-2 px-2 pb-[var(--safe-area-inset-bottom)]">
          <Button
            type="button"
            variant="secondary"
            className="h-9 flex-1 rounded-[10px] border-2 border-foreground/50 text-sm"
            onClick={back}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            className="h-9 flex-1 rounded-[10px] border-2 border-primary-hover bg-primary-hover text-sm text-primary-foreground"
            disabled={busy || !email || (isNew && password.length < 8)}
          >
            {busy ? "Saving…" : isNew ? "Create account" : "Save changes"}
          </Button>
        </div>
      </form>
    </section>
  );
}
