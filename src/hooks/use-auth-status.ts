import { useQuery } from "@tanstack/react-query";
import { getStore, isSyncStore, isTauri } from "@/lib/db/store";
import { queryKeys } from "@/lib/query-keys";
import { getAuthStatus, getMe } from "@/lib/sync/api";
import { getSyncToken } from "@/lib/sync/credentials";

export interface AuthStatusView {
  needsBootstrap: boolean;
  isAdmin: boolean;
  serverUrl: string | null;
}

const UNAVAILABLE: AuthStatusView = {
  needsBootstrap: false,
  isAdmin: false,
  serverUrl: null,
};

/** One anonymous status probe plus an optional /auth/me for admin UI gating. */
export function useAuthStatus() {
  return useQuery({
    queryKey: queryKeys.authStatus,
    queryFn: async (): Promise<AuthStatusView> => {
      if (!isTauri()) return UNAVAILABLE;
      const store = await getStore();
      if (!isSyncStore(store)) return UNAVAILABLE;
      const { serverUrl } = await store.getSyncState();
      if (!serverUrl) return UNAVAILABLE;

      const status = await getAuthStatus(serverUrl).catch(() => ({ needsBootstrap: false }));
      let isAdmin = false;
      const token = await getSyncToken().catch(() => null);
      if (token) {
        try {
          const me = await getMe(serverUrl, token);
          isAdmin = me.role === "admin" && me.active;
        } catch {
          // A stale token just hides admin navigation; sign-in still works.
        }
      }
      return { needsBootstrap: status.needsBootstrap, isAdmin, serverUrl };
    },
    staleTime: 30_000,
  });
}
