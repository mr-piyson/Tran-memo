import { Suspense, lazy, useEffect, useMemo, useRef } from "react";
import { useLocation, useNavigate, useParams, useRouter } from "@tanstack/react-router";
import AppSidebar from "@/components/layout/AppSidebar";
import PaneTransition from "@/components/layout/PaneTransition";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import EntityPanel from "@/features/entity/EntityDialog";
import InvoiceDialog from "@/features/invoice/InvoiceDialog";
import { EntityDetail } from "@/features/entity/EntityDetail";
import { EntityList } from "@/features/entity/EntityList";
import { InvoiceDetail } from "@/features/invoice/InvoiceDetail";
import { InvoiceList } from "@/features/invoice/InvoiceList";
import {
  useAddInvoiceLine,
  useDeleteInvoice,
  useInvoiceLines,
  useInvoiceSummaries,
  useInvoices,
  useRemoveInvoiceLine,
  useUpdateInvoiceLine,
} from "@/hooks/use-invoices";
import { useDeleteEntity, useEntities } from "@/hooks/use-entities";
import { useAuthStatus } from "@/hooks/use-auth-status";
import { useCategories } from "@/hooks/use-categories";
import { useSettings } from "@/hooks/use-settings";
import { useIsMobile } from "@/hooks/use-mobile";
import { isTauri, type Entity, type Invoice } from "@/lib/db/store";
import { paneDirection, paneKey, type PaneKey } from "@/lib/motion";
import { useUIStore } from "@/store/ui";

// Charts are heavy; keep them out of the main bundle until a report is opened.
const AdminSetupPanel = lazy(() => import("@/features/admin/AdminSetupPanel"));
const AccountsPanel = lazy(() => import("@/features/admin/AccountsPanel"));
const AccountFormPanel = lazy(() => import("@/features/admin/AccountFormPanel"));
const ReportsPage = lazy(() => import("@/features/report/ReportsPage"));
const TrashPage = lazy(() => import("@/features/trash/TrashPage"));
const SettingsPage = lazy(() => import("@/features/setting/SettingsPage"));

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Android's hardware back button pops dialogs, then the route stack. */
function useAndroidBack(pathname: string) {
  const router = useRouter();
  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    let listener: { unregister(): Promise<void> } | undefined;
    void import("@tauri-apps/api/app")
      .then(({ onBackButtonPress, exit }) =>
        onBackButtonPress(() => {
          const state = useUIStore.getState();
          if (state.contactPickerOpen) return state.closeContactPicker();
          if (state.dialog) return state.closeDialog();
          if (state.confirm) return state.closeConfirm();
          if (pathname !== "/") return router.history.back();
          void exit(0);
        }),
      )
      .then((handle) => {
        if (cancelled) void handle.unregister();
        else listener = handle;
      });
    return () => {
      cancelled = true;
      void listener?.unregister();
    };
  }, [router, pathname]);
}

function LoadingPane() {
  return <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">Loading…</div>;
}

export default function App() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const params = useParams({ strict: false }) as { entityId?: string; invoiceId?: string };

  const entityId = params.entityId ? Number(params.entityId) : null;
  const explicitInvoiceId = params.invoiceId ? Number(params.invoiceId) : null;
  const isDetail = pathname.endsWith("/detail");
  const isReports = pathname === "/reports";
  const isTrash = pathname === "/trash";
  const isSettings = pathname.startsWith("/settings");
  const isEntityForm =
    pathname.startsWith("/entities/") &&
    (pathname === "/entities/new" || pathname.endsWith("/edit"));
  const isSetupAdmin = pathname === "/setup/admin";
  const isAccounts = pathname.startsWith("/admin/accounts");
  const isAccountForm = isAccounts && (pathname.endsWith("/new") || pathname.endsWith("/edit"));
  const isStandalone =
    isReports || isTrash || isSettings || isEntityForm || isSetupAdmin || isAccounts;

  const error = useUIStore((state) => state.error);
  const setError = useUIStore((state) => state.setError);
  const openDialog = useUIStore((state) => state.openDialog);
  const requestConfirm = useUIStore((state) => state.requestConfirm);

  const entitiesQuery = useEntities();
  const summariesQuery = useInvoiceSummaries();
  const invoicesQuery = useInvoices(entityId);
  const categoriesQuery = useCategories();
  const settingsQuery = useSettings();
  const authStatus = useAuthStatus();

  // An invoice is selected only when the route names one; never fall back to
  // the first invoice so an unselected state stays visible and intentional.
  const selectedInvoiceId = entityId === null ? null : explicitInvoiceId;
  const linesQuery = useInvoiceLines(isDetail || isStandalone ? null : selectedInvoiceId);

  const entities = entitiesQuery.data ?? [];
  const invoices = entityId === null ? [] : (invoicesQuery.data ?? []);
  const summaries = summariesQuery.data ?? [];
  const selectedEntity = entities.find((entity) => entity.id === entityId) ?? null;
  const selectedInvoice = invoices.find((invoice) => invoice.id === selectedInvoiceId) ?? null;
  const dateFormat = settingsQuery.data?.dateFormat ?? "DD/MM/YYYY";
  const layoutDirection = settingsQuery.data?.direction ?? "ltr";

  const entityTotal = useMemo(
    () =>
      summaries
        .filter((summary) => summary.entityId === entityId)
        .reduce((sum, summary) => sum + summary.expense, 0),
    [summaries, entityId],
  );
  const invoiceTotal = summaries.find((summary) => summary.invoiceId === selectedInvoiceId)?.expense ?? 0;

  const mobilePane = paneKey(pathname);
  useAndroidBack(pathname);

  // A fresh server sends the client to the one-time admin setup; once an admin
  // exists that route redirects away so it can never be revisited.
  useEffect(() => {
    const status = authStatus.data;
    if (!status) return;
    if (status.needsBootstrap && pathname !== "/setup/admin") {
      void navigate({ to: "/setup/admin" });
    } else if (status.serverUrl && !status.needsBootstrap && pathname === "/setup/admin") {
      void navigate({ to: "/" });
    } else if (isAccounts && status.serverUrl && !status.isAdmin) {
      void navigate({ to: "/" });
    }
  }, [authStatus.data, pathname, isAccounts, navigate]);

  // One place applies the persisted direction to the document root; all panes
  // then inherit it and use logical spacing utilities.
  useEffect(() => {
    document.documentElement.dir = layoutDirection;
  }, [layoutDirection]);

  const router = useRouter();
  const isMobile = useIsMobile();
  const previousPane = useRef<PaneKey | null>(null);
  const direction = paneDirection(previousPane.current, mobilePane);
  useEffect(() => {
    previousPane.current = mobilePane;
  }, [mobilePane]);

  const deleteEntityMutation = useDeleteEntity();
  const deleteInvoiceMutation = useDeleteInvoice(selectedInvoiceId ?? -1);
  const addLineMutation = useAddInvoiceLine(selectedInvoiceId ?? -1);
  const updateLineMutation = useUpdateInvoiceLine(selectedInvoiceId ?? -1);
  const removeLineMutation = useRemoveInvoiceLine(selectedInvoiceId ?? -1);

  function requestDeleteEntity(target?: Entity) {
    const entity = target ?? selectedEntity;
    if (!entity) return;
    requestConfirm({
      title: `Delete ${entity.name}?`,
      description: "All invoices and lines for this entity will be removed.",
      onConfirm: async () => {
        try {
          await deleteEntityMutation.mutateAsync(entity.id);
          if (entityId === entity.id) void navigate({ to: "/" });
        } catch (cause) {
          setError(errorMessage(cause));
        }
      },
    });
  }

  function requestDeleteInvoice(target?: Invoice) {
    const invoice = target ?? selectedInvoice;
    if (!invoice || entityId === null) return;
    requestConfirm({
      title: `Delete ${invoice.code}?`,
      description: "This invoice and all its lines will be removed.",
      onConfirm: async () => {
        try {
          await deleteInvoiceMutation.mutateAsync();
          void navigate({ to: "/entities/$entityId", params: { entityId: String(entityId) } });
        } catch (cause) {
          setError(errorMessage(cause));
        }
      },
    });
  }

  const displayedError =
    error ??
    [
      entitiesQuery.error,
      summariesQuery.error,
      invoicesQuery.error,
      linesQuery.error,
      categoriesQuery.error,
      settingsQuery.error,
    ].find((queryError) => queryError !== null)?.message ??
    null;

  const entitiesPane = (
    <EntityList
      entities={entities}
      summaries={summaries}
      selectedId={entityId}
      dateFormat={dateFormat}
      active={mobilePane === "entities"}
      desktopActive={entityId === null || isDetail}
      onSelect={(id) =>
        void navigate({ to: "/entities/$entityId", params: { entityId: String(id) } })
      }
      onNewEntity={() => void navigate({ to: "/entities/new" })}
      onEditEntity={(entity) =>
          void navigate({
            to: "/entities/$entityId/edit",
            params: { entityId: String(entity.id) },
          })
        }
      onDeleteEntity={requestDeleteEntity}
      onDetailEntity={(entity) =>
        void navigate({
          to: "/entities/$entityId/detail",
          params: { entityId: String(entity.id) },
        })
      }
    />
  );

  const invoicesPane = (
    <InvoiceList
      entity={selectedEntity}
      invoices={invoices}
      summaries={summaries}
      total={entityTotal}
      selectedId={selectedInvoiceId}
      dateFormat={dateFormat}
      active={mobilePane === "invoices"}
      desktopActive={!isDetail && entityId !== null}
      onBack={() => void navigate({ to: "/" })}
      onSelect={(id) =>
        void navigate({
          to: "/entities/$entityId/invoices/$invoiceId",
          params: { entityId: String(entityId), invoiceId: String(id) },
        })
      }
      onNewInvoice={() => openDialog("newInvoice")}
      onEditInvoice={(invoice) => openDialog("editInvoice", invoice.id)}
      onDeleteInvoice={requestDeleteInvoice}
      onDetailEntity={(entity) =>
        void navigate({
          to: "/entities/$entityId/detail",
          params: { entityId: String(entity.id) },
        })
      }
      onEditEntity={(entity) =>
          void navigate({
            to: "/entities/$entityId/edit",
            params: { entityId: String(entity.id) },
          })
        }
      onDeleteEntity={() => requestDeleteEntity()}
    />
  );

  const invoicePane = isStandalone ? null : (
    <InvoiceDetail
      entity={selectedEntity}
      invoice={selectedInvoice}
      pages={linesQuery.data?.pages ?? []}
      total={invoiceTotal}
      categories={categoriesQuery.data ?? []}
      dateFormat={dateFormat}
      active={mobilePane === "invoice"}
      isLoading={linesQuery.isLoading}
      isFetchingNextPage={linesQuery.isFetchingNextPage}
      hasNextPage={linesQuery.hasNextPage}
      onLoadOlder={() => void linesQuery.fetchNextPage()}
      onBack={() =>
        void navigate(
          entityId === null
            ? { to: "/" }
            : { to: "/entities/$entityId", params: { entityId: String(entityId) } },
        )
      }
      onEditInvoice={() => openDialog("editInvoice", selectedInvoiceId)}
      onDeleteInvoice={() => requestDeleteInvoice()}
      onAddLine={async (input) => {
        if (selectedInvoiceId === null) return;
        await addLineMutation.mutateAsync(input);
      }}
      onUpdateLine={async ({ id, ...patch }) => {
        await updateLineMutation.mutateAsync({ id, patch });
      }}
      onRemoveLine={async (id) => {
        await removeLineMutation.mutateAsync(id);
      }}
    />
  );

  const detailPane = isDetail ? (
    <EntityDetail
      entity={selectedEntity}
      total={entityTotal}
      dateFormat={dateFormat}
      active
      desktopActive
      onClose={() =>
        void navigate({ to: "/entities/$entityId", params: { entityId: String(entityId) } })
      }
      onEditEntity={(entity) =>
          void navigate({
            to: "/entities/$entityId/edit",
            params: { entityId: String(entity.id) },
          })
        }
      onDeleteEntity={requestDeleteEntity}
    />
  ) : null;

  const standalonePane = isReports ? (
    <ReportsPage />
  ) : isTrash ? (
    <TrashPage />
  ) : isSetupAdmin ? (
    <AdminSetupPanel />
  ) : isAccountForm ? (
    <AccountFormPanel />
  ) : isAccounts ? (
    <AccountsPanel />
  ) : isEntityForm ? (
    <EntityPanel entity={selectedEntity} entityId={entityId} />
  ) : isSettings ? (
    <SettingsPage />
  ) : null;

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={false}>
        {/* h-dvh keeps desktop full-screen; the padding carves out Android safe
            areas inside that box (border-box sizing), so nothing collapses. */}
        <div
          className="flex h-dvh w-full overflow-hidden bg-background text-foreground"
          style={{
            padding:
              "var(--safe-area-inset-top) var(--safe-area-inset-right) var(--safe-area-inset-bottom) var(--safe-area-inset-left)",
          }}
        >
          <AppSidebar
            layoutDirection={layoutDirection}
            showAccounts={authStatus.data?.isAdmin ?? false}
            onEntities={() => void navigate({ to: "/" })}
            onNewEntity={() => void navigate({ to: "/entities/new" })}
            onReports={() => void navigate({ to: "/reports" })}
            onTrash={() => void navigate({ to: "/trash" })}
            onAccounts={() => void navigate({ to: "/admin/accounts" })}
            onSettings={() => void navigate({ to: "/settings" })}
          />

          <SidebarInset className="min-w-0">
            <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
              {isMobile ? (
                <PaneTransition
                  paneKey={mobilePane}
                  direction={direction}
                  layoutDirection={layoutDirection}
                  canGoBack={mobilePane !== "entities"}
                  onBack={() => void router.history.back()}
                >
                  {mobilePane === "entities" ? (
                    entitiesPane
                  ) : mobilePane === "invoices" ? (
                    invoicesPane
                  ) : mobilePane === "invoice" ? (
                    invoicePane
                  ) : mobilePane === "detail" ? (
                    detailPane
                  ) : (
                    <Suspense fallback={<LoadingPane />}>{standalonePane}</Suspense>
                  )}
                </PaneTransition>
              ) : isStandalone ? (
                <Suspense fallback={<LoadingPane />}>{standalonePane}</Suspense>
              ) : (
                <>
                  {entitiesPane}
                  {invoicesPane}
                  {invoicePane}
                  {detailPane}
                </>
              )}
            </div>

            {displayedError && (
              <Alert
                variant="destructive"
                className="fixed inset-x-0 bottom-20 z-50 mx-auto w-fit shadow-lg md:bottom-6"
              >
                <AlertDescription>{displayedError}</AlertDescription>
              </Alert>
            )}

            <InvoiceDialog entityId={entityId} />
            <ConfirmDialog />
          </SidebarInset>
        </div>
      </SidebarProvider>
    </TooltipProvider>
  );
}
