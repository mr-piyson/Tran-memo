import { useMutation, useQuery } from "@tanstack/react-query";
import { useInvalidate } from "@/hooks/use-invalidate";
import { getStore, isSyncStore } from "@/lib/db/store";
import { queryKeys } from "@/lib/query-keys";
import {
  createAccount,
  disableAccount,
  getAccount,
  listAccounts,
  updateAccount,
  type AccountPatch,
  type NewAccount,
} from "@/lib/sync/api";
import { getSyncToken } from "@/lib/sync/credentials";

async function adminSession() {
  const store = await getStore();
  if (!isSyncStore(store)) throw new Error("Sync is unavailable on this device.");
  const { serverUrl } = await store.getSyncState();
  if (!serverUrl) throw new Error("Set a sync server URL first.");
  const token = await getSyncToken();
  if (!token) throw new Error("Sign in as an admin first.");
  return { serverUrl, token };
}

export function useAccounts(limit = 50, offset = 0) {
  return useQuery({
    queryKey: [...queryKeys.accounts, limit, offset] as const,
    queryFn: async () => {
      const { serverUrl, token } = await adminSession();
      return listAccounts(serverUrl, token, limit, offset);
    },
  });
}

export function useAccount(id: string | null) {
  return useQuery({
    queryKey: queryKeys.account(id ?? ""),
    enabled: id !== null,
    queryFn: async () => {
      if (id === null) throw new Error("No account selected.");
      const { serverUrl, token } = await adminSession();
      return getAccount(serverUrl, token, id);
    },
  });
}

export function useCreateAccount() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: NewAccount) => {
      const { serverUrl, token } = await adminSession();
      return createAccount(serverUrl, token, input);
    },
    onSuccess: invalidate,
  });
}

export function useUpdateAccount() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: AccountPatch }) => {
      const { serverUrl, token } = await adminSession();
      return updateAccount(serverUrl, token, id, patch);
    },
    onSuccess: invalidate,
  });
}

export function useDisableAccount() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const { serverUrl, token } = await adminSession();
      return disableAccount(serverUrl, token, id);
    },
    onSuccess: invalidate,
  });
}
