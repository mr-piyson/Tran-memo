import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  CoinsIcon,
  MessageCircleIcon,
  ReceiptTextIcon,
  RotateCcwIcon,
  SearchIcon,
  TagsIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import ListGrid from "@/components/shared/ListGrid";
import { EmptyPanel, headerClass, headerSubClass, headerTitleClass } from "@/components/shared/panel";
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
import { useRestoreTrash, useTrash } from "@/hooks/use-trash";
import { useSettings } from "@/hooks/use-settings";
import { isTauri, type SyncEntityType, type TrashedRow } from "@/lib/db/store";
import { formatDate, formatTime } from "@/lib/format/date";
import { formatAmount } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/store/ui";

const LABELS: Record<SyncEntityType, string> = {
  entities: "Entity",
  invoices: "Invoice",
  invoice_lines: "Line",
  categories: "Category",
};

const ICONS: Record<SyncEntityType, LucideIcon> = {
  entities: MessageCircleIcon,
  invoices: ReceiptTextIcon,
  invoice_lines: CoinsIcon,
  categories: TagsIcon,
};

/** A restored entity also restores its invoices and lines, so pick the parent first. */
const PRIMARY_RANK: Record<SyncEntityType, number> = {
  entities: 0,
  categories: 1,
  invoices: 2,
  invoice_lines: 3,
};

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

function payloadText(payload: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

export interface TrashGroup {
  id: string;
  primary: TrashedRow;
  rows: TrashedRow[];
  deletedAt: string;
  title: string;
  totalCount: number;
}

/** One row per deletion group; filtering hides rows but never splits a restore group. */
export function buildTrashGroups(
  rows: TrashedRow[],
  type: SyncEntityType | "all",
  query: string,
): TrashGroup[] {
  const needle = query.trim().toLowerCase();
  const keyOf = (row: TrashedRow) =>
    row.deletedGroupId ?? `row:${row.entityType}:${row.publicId}`;

  const totalByGroup = new Map<string, number>();
  for (const row of rows) {
    const key = keyOf(row);
    totalByGroup.set(key, (totalByGroup.get(key) ?? 0) + 1);
  }

  const filtered = rows.filter((row) => {
    if (type !== "all" && row.entityType !== type) return false;
    if (!needle) return true;
    return [
      LABELS[row.entityType],
      payloadText(row.payload, ["name", "label", "code", "description"]),
      row.publicId,
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const byGroup = new Map<string, TrashedRow[]>();
  for (const row of filtered) {
    const key = keyOf(row);
    const bucket = byGroup.get(key) ?? [];
    bucket.push(row);
    byGroup.set(key, bucket);
  }

  return [...byGroup.entries()]
    .map(([id, grouped]): TrashGroup => {
      const sorted = [...grouped].sort(
        (a, b) =>
          PRIMARY_RANK[a.entityType] - PRIMARY_RANK[b.entityType] ||
          b.deletedAt.localeCompare(a.deletedAt),
      );
      const primary = sorted[0] as TrashedRow;
      const newest = [...grouped].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))[0];
      return {
        id,
        primary,
        rows: sorted,
        deletedAt: newest?.deletedAt ?? primary.deletedAt,
        title:
          payloadText(primary.payload, ["name", "label", "code", "description"]) ||
          LABELS[primary.entityType],
        totalCount: totalByGroup.get(id) ?? sorted.length,
      };
    })
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

export default function TrashPage() {
  const navigate = useNavigate();
  const { data: rows = [], isLoading } = useTrash();
  const restore = useRestoreTrash();
  const { data: settings } = useSettings();
  const setError = useUIStore((state) => state.setError);
  const requestConfirm = useUIStore((state) => state.requestConfirm);
  const dateFormat = settings?.dateFormat ?? "DD/MM/YYYY";
  const [type, setType] = useState<SyncEntityType | "all">("all");
  const [query, setQuery] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const groups = useMemo(() => buildTrashGroups(rows, type, query), [rows, type, query]);

  async function restoreGroup(group: TrashGroup) {
    setPendingId(group.id);
    setMessage("");
    try {
      await restore.mutateAsync([group.rows]);
      setMessage(`Restored ${group.title}.`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPendingId(null);
    }
  }

  function restoreAll() {
    const filtered = type !== "all" || query.trim() !== "";
    requestConfirm({
      title: filtered ? "Restore the shown items?" : "Restore everything in Trash?",
      description: filtered
        ? "All deletion groups currently shown will be restored."
        : "All deleted entities, invoices, lines and categories will be restored.",
      confirmLabel: "Restore all",
      onConfirm: async () => {
        await restore.mutateAsync(groups.map((group) => group.rows));
        setMessage("Everything in Trash was restored.");
      },
    });
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className={headerClass}>
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => void navigate({ to: "/" })}>
          <BackIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={cn(headerTitleClass, "truncate")}>Trash</div>
          <div className={cn(headerSubClass, "hidden truncate sm:block")}>
            Deleted items stay here until you restore them
          </div>
        </div>
        {isTauri() && groups.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            aria-label="Restore all"
            disabled={restore.isPending}
            onClick={restoreAll}
          >
            <RotateCcwIcon />
            <span className="hidden sm:inline">Restore all</span>
          </Button>
        )}
      </div>

      {!isTauri() ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">
          Trash is available in the installed app.
        </div>
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-2 px-3 py-2">
            <div className="relative min-w-0 flex-1">
              <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search trash"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search deleted items"
                className="h-9 ps-8"
              />
            </div>
            <Select
              value={type}
              onValueChange={(value) => value && setType(value as SyncEntityType | "all")}
            >
              <SelectTrigger aria-label="Filter by type" className="h-9 w-28 shrink-0 sm:w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectGroup>
                  <SelectItem value="all">All types</SelectItem>
                  <SelectItem value="entities">Entities</SelectItem>
                  <SelectItem value="invoices">Invoices</SelectItem>
                  <SelectItem value="invoice_lines">Lines</SelectItem>
                  <SelectItem value="categories">Categories</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <div className="shrink-0 px-3 pb-1 text-[11px] text-muted-foreground">
            {rows.length} deleted {rows.length === 1 ? "item" : "items"} · {groups.length}{" "}
            {groups.length === 1 ? "group" : "groups"}
          </div>

          {isLoading ? (
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              Loading…
            </div>
          ) : groups.length === 0 ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <EmptyPanel
                text={
                  rows.length === 0
                    ? "Nothing in the trash."
                    : "No deleted items match your search."
                }
                icon={<Trash2Icon strokeWidth={1} className="size-[90px]" />}
              />
            </div>
          ) : (
            <ListGrid
              rows={groups}
              getRowId={(group) => group.id}
              rowHeight={76}
              renderRow={(group) => {
                const Icon = ICONS[group.primary.entityType];
                const amount =
                  group.primary.entityType === "invoice_lines" &&
                  typeof group.primary.payload.amountMinor === "number"
                    ? `${formatAmount(group.primary.payload.amountMinor)} · `
                    : "";
                return (
                  <div className="w-full px-3 py-1">
                    <div className="flex w-full items-center gap-3 rounded-[10px] border-2 border-surface-sunken bg-card px-3 py-2">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                        <Icon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium" title={group.title}>
                          {group.title}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {LABELS[group.primary.entityType]}
                          {group.totalCount > 1 ? ` · ${group.totalCount} items` : ""} · {amount}
                          {formatDate(group.deletedAt, dateFormat)} {formatTime(group.deletedAt)}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Restore ${group.title}`}
                        disabled={pendingId !== null || restore.isPending}
                        onClick={() => void restoreGroup(group)}
                      >
                        <RotateCcwIcon />
                        {group.totalCount > 1 ? `Restore ${group.totalCount}` : "Restore"}
                      </Button>
                    </div>
                  </div>
                );
              }}
            />
          )}

          {message && (
            <p className="shrink-0 px-3 py-2 text-xs text-muted-foreground">{message}</p>
          )}
        </>
      )}
    </section>
  );
}
