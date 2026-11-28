import { useQueryClient } from "@tanstack/react-query";

/** Local SQLite means a full invalidate is cheap; hooks add optimistic paths where it matters. */
export function useInvalidate() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}
