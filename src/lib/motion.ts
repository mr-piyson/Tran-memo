export type PaneKey =
  | "entities"
  | "invoices"
  | "invoice"
  | "detail"
  | "entityForm"
  | "setupAdmin"
  | "accounts"
  | "accountForm"
  | "reports"
  | "trash"
  | "settings"
  | "settingsSection";
export type PaneDirection = -1 | 0 | 1;

export const MOTION = {
  duration: 0.26,
  ease: [0.2, 0, 0, 1] as const,
  dismissOffset: 90,
  dismissVelocity: 500,
};

export function paneKey(pathname: string): PaneKey {
  if (pathname.startsWith("/setup/admin")) return "setupAdmin";
  if (pathname.startsWith("/admin/accounts")) {
    return pathname === "/admin/accounts" ? "accounts" : "accountForm";
  }
  if (
    pathname.startsWith("/entities/") &&
    (pathname === "/entities/new" || pathname.endsWith("/edit"))
  ) {
    return "entityForm";
  }
  if (pathname.startsWith("/reports")) return "reports";
  if (pathname.startsWith("/trash")) return "trash";
  if (pathname.startsWith("/settings/")) return "settingsSection";
  if (pathname.startsWith("/settings")) return "settings";
  if (pathname.endsWith("/detail")) return "detail";
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length >= 4) return "invoice";
  if (segments.length >= 2) return "invoices";
  return "entities";
}

function depth(key: PaneKey): number {
  if (key === "entities") return 0;
  if (
    key === "invoices" ||
    key === "reports" ||
    key === "trash" ||
    key === "settings" ||
    key === "accounts" ||
    key === "setupAdmin"
  ) {
    return 1;
  }
  if (key === "settingsSection") return 2;
  return 2;
}

/** Detail and invoice are the same stack depth, so navigating between them fades. */
export function paneDirection(previous: PaneKey | null, current: PaneKey): PaneDirection {
  if (!previous) return 0;
  const delta = depth(current) - depth(previous);
  return delta > 0 ? 1 : delta < 0 ? -1 : 0;
}
