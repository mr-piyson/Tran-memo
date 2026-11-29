import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import App from "@/app/App";

// Tauri has no URL bar, so memory history is the correct backend. On mobile the
// route depth doubles as the pane back-stack; the Android back button drives
// `router.history.back()` (see useAndroidBack in App.tsx). Panes are rendered by
// App itself, so these routes carry params only.
const rootRoute = createRootRoute({ component: App });

export const entitiesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
});

export const invoicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entities/$entityId",
});

export const invoiceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entities/$entityId/invoices/$invoiceId",
});

export const entityDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entities/$entityId/detail",
});

export const newEntityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entities/new",
});

export const editEntityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entities/$entityId/edit",
});

export const setupAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/setup/admin",
});

export const accountsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/accounts",
});

export const newAccountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/accounts/new",
});

export const editAccountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/accounts/$accountId/edit",
});

export const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reports",
});

export const trashRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/trash",
});

export const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
});

export const settingsSectionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings/$section",
});

const routeTree = rootRoute.addChildren([
  entitiesRoute,
  invoicesRoute,
  invoiceRoute,
  entityDetailRoute,
  newEntityRoute,
  editEntityRoute,
  setupAdminRoute,
  accountsRoute,
  newAccountRoute,
  editAccountRoute,
  reportsRoute,
  trashRoute,
  settingsRoute,
  settingsSectionRoute,
]);

export const router = createRouter({
  routeTree,
  history: createMemoryHistory(),
  defaultPreload: false,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
