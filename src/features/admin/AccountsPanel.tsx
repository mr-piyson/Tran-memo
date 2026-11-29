import { useNavigate } from "@tanstack/react-router";
import { PencilIcon, ShieldIcon, Trash2Icon, UserRoundIcon } from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import ListGrid from "@/components/shared/ListGrid";
import { EmptyPanel, headerClass, headerSubClass, headerTitleClass } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { useAccounts, useDisableAccount } from "@/hooks/use-accounts";
import { useUIStore } from "@/store/ui";
import type { Account } from "@/lib/sync/api";
import { cn } from "@/lib/utils";

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function AccountsPanel() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useAccounts(200, 0);
  const disable = useDisableAccount();
  const requestConfirm = useUIStore((state) => state.requestConfirm);
  const setError = useUIStore((state) => state.setError);
  const accounts = data?.accounts ?? [];

  function askDisable(account: Account) {
    requestConfirm({
      title: `Disable ${account.email}?`,
      description: "Their sync data is kept, but they will be signed out and cannot sign in again.",
      confirmLabel: "Disable account",
      onConfirm: async () => {
        try {
          await disable.mutateAsync(account.id);
        } catch (cause) {
          setError(errorMessage(cause));
        }
      },
    });
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className={headerClass}>
        <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={() => void navigate({ to: "/" })}>
          <BackIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={cn(headerTitleClass, "truncate")}>Accounts</div>
          <div className={cn(headerSubClass, "hidden truncate sm:block")}>
            {data ? `${data.total} ${data.total === 1 ? "account" : "accounts"}` : "Manage who can sync"}
          </div>
        </div>
        <Button
          size="sm"
          aria-label="New account"
          onClick={() => void navigate({ to: "/admin/accounts/new" })}
        >
          <UserRoundIcon />
          <span className="hidden sm:inline">New account</span>
        </Button>
      </div>

      {isLoading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Loading accounts…
        </div>
      ) : accounts.length === 0 ? (
        <EmptyPanel
          text={error ? errorMessage(error) : "No accounts found."}
          icon={<UserRoundIcon strokeWidth={1} className="size-[90px]" />}
        />
      ) : (
        <>
          <div className="shrink-0 px-3 pb-1 text-[11px] text-muted-foreground">
            Deleting an account only disables it — synced data is never removed.
          </div>
          <ListGrid
            rows={accounts}
            getRowId={(account) => account.id}
            rowHeight={72}
            renderRow={(account) => {
              const Icon = account.role === "admin" ? ShieldIcon : UserRoundIcon;
              return (
                <div className="w-full px-3 py-1">
                  <div className="flex w-full items-center gap-3 rounded-[10px] border-2 border-surface-sunken bg-card px-3 py-2">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium" title={account.email}>
                        {account.email}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {account.role}
                        {account.active ? "" : " · disabled"}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit ${account.email}`}
                      onClick={() =>
                        void navigate({
                          to: "/admin/accounts/$accountId/edit",
                          params: { accountId: account.id },
                        })
                      }
                    >
                      <PencilIcon />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Disable ${account.email}`}
                      disabled={disable.isPending || !account.active}
                      onClick={() => askDisable(account)}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                </div>
              );
            }}
          />
        </>
      )}
    </section>
  );
}
