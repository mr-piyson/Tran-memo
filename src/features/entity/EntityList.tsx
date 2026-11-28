import { useMemo, useState } from "react";
import {
  InfoIcon,
  PencilIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import Logo from "@/assets/Logo";
import { AvatarForEntity } from "@/features/entity/EntityAvatar";
import ListGrid from "@/components/shared/ListGrid";
import {
  EmptyPanel,
  fabClass,
  headerClass,
  headerSubClass,
  headerTitleClass,
  rowMetaClass,
  useDebounced,
} from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuList,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { DateFormat, Entity, InvoiceSummary } from "@/lib/db/store";
import { formatAmount } from "@/lib/format/money";
import { formatListDate } from "@/lib/format/date";
import { cn } from "@/lib/utils";

interface EntitySummary {
  expense: number;
  count: number;
  lastCreatedAt: string | null;
}

/** Roll invoice-level SQL aggregates up to entities without scanning raw lines. */
function summarizeByEntity(summaries: InvoiceSummary[]): Map<number, EntitySummary> {
  const result = new Map<number, EntitySummary>();
  for (const invoice of summaries) {
    const current = result.get(invoice.entityId) ?? { expense: 0, count: 0, lastCreatedAt: null };
    current.expense += invoice.expense;
    current.count += invoice.count;
    if (
      invoice.lastCreatedAt &&
      (!current.lastCreatedAt || invoice.lastCreatedAt > current.lastCreatedAt)
    ) {
      current.lastCreatedAt = invoice.lastCreatedAt;
    }
    result.set(invoice.entityId, current);
  }
  return result;
}

export function EntityList({
  entities,
  summaries: invoiceSummaries,
  selectedId,
  dateFormat,
  active,
  desktopActive,
  onSelect,
  onNewEntity,
  onEditEntity,
  onDeleteEntity,
  onDetailEntity,
}: {
  entities: Entity[];
  summaries: InvoiceSummary[];
  selectedId: number | null;
  dateFormat: DateFormat;
  active: boolean;
  desktopActive: boolean;
  onSelect: (id: number) => void;
  onNewEntity: () => void;
  onEditEntity: (entity: Entity) => void;
  onDeleteEntity: (entity: Entity) => void;
  onDetailEntity: (entity: Entity) => void;
}) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const filtered = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    return query
      ? entities.filter(
          (entity) =>
            entity.name.toLowerCase().includes(query) ||
            (entity.kind ?? "").toLowerCase().includes(query),
        )
      : entities;
  }, [entities, debouncedSearch]);
  const summaries = useMemo(() => summarizeByEntity(invoiceSummaries), [invoiceSummaries]);

  return (
    <section
      className={cn(
        "relative flex min-h-0 w-full shrink-0 flex-col border-e lg:w-80",
        !active && "max-lg:hidden",
        !desktopActive && "lg:hidden",
      )}
    >
      <div className={headerClass}>
        <SidebarTrigger className="-ms-1" />
        <Logo width="26" height="30" primaryColor="var(--primary)" title="" />
        <div className="min-w-0 flex-1">
          <div className={headerTitleClass}>Ledger</div>
          <div className={headerSubClass}>Entities</div>
        </div>
      </div>

      <div className="shrink-0 px-3 py-3">
        <div className="flex h-10 items-center gap-2.5 rounded-[10px] border-2 border-border-accent bg-panel px-3 text-text-soft">
          <SearchIcon className="size-5 shrink-0" />
          <Input
            type="search"
            aria-label="Search entities"
            placeholder="Search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-base text-foreground shadow-none ring-0 placeholder:text-muted-foreground focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <EmptyPanel text={search ? "No matches" : "There are no entities yet"} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 pb-24">
          <ListGrid
            rows={filtered}
            getRowId={(entity) => String(entity.id)}
            rowHeight={72}
            renderRow={(entity) => {
              const summary = summaries.get(entity.id);
              return (
                <ContextMenu>
                  <ContextMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        className={cn(
                          "h-full min-h-0 w-full items-center justify-start gap-3 rounded-xl px-3 py-3 text-start transition-[background-color]",
                          "hover:bg-overlay-hover",
                          selectedId === entity.id && "bg-accent",
                        )}
                        aria-label={`Open ${entity.name}`}
                        onClick={() => onSelect(entity.id)}
                      />
                    }
                  >
                    <AvatarForEntity entity={entity} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[15px]" title={entity.name}>
                          {entity.name}
                        </span>
                        {summary?.lastCreatedAt && (
                          <span className={cn(rowMetaClass, "shrink-0")}>
                            {formatListDate(summary.lastCreatedAt, dateFormat)}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 flex items-center justify-between gap-2">
                        <span
                          className={cn(rowMetaClass, "truncate")}
                          title={`${entity.kind || "Entity"}${summary ? ` · ${summary.count} lines` : " · no lines"}`}
                        >
                          {entity.kind || "Entity"}
                          {summary ? ` · ${summary.count} lines` : " · no lines"}
                        </span>
                        {summary && summary.expense > 0 && (
                          <span className="shrink-0 text-sm font-medium tabular-nums text-danger">
                            −{formatAmount(summary.expense)}
                          </span>
                        )}
                      </span>
                    </span>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuList>
                      <ContextMenuItem onClick={() => onDetailEntity(entity)}>
                        <InfoIcon />
                        Detail &amp; stats
                      </ContextMenuItem>
                      <ContextMenuItem onClick={() => onEditEntity(entity)}>
                        <PencilIcon />
                        Edit entity
                      </ContextMenuItem>
                      <ContextMenuItem variant="destructive" onClick={() => onDeleteEntity(entity)}>
                        <Trash2Icon />
                        Delete entity
                      </ContextMenuItem>
                    </ContextMenuList>
                  </ContextMenuContent>
                </ContextMenu>
              );
            }}
          />
        </div>
      )}

      <Button className={fabClass} aria-label="New entity" onClick={onNewEntity}>
        <span className="text-2xl leading-none">+</span>
      </Button>
    </section>
  );
}
