import { useMemo, type CSSProperties } from "react";
import { ReceiptTextIcon, Trash2Icon } from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import { AvatarForEntity } from "@/features/entity/EntityAvatar";
import { InvoiceLineComposer, type NewLineInput } from "@/features/invoice/InvoiceLineComposer";
import ListGrid from "@/components/shared/ListGrid";
import {
  EmptyPanel,
  headerClass,
  headerSubClass,
  headerTitleClass,
} from "@/components/shared/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  Category,
  DateFormat,
  Entity,
  Invoice,
  InvoiceLine,
  InvoiceLinePage,
} from "@/lib/db/store";
import { formatDate, formatTime } from "@/lib/format/date";
import { formatAmount } from "@/lib/format/money";
import { cn } from "@/lib/utils";

type LineRow =
  | { kind: "divider"; id: string; label: string }
  | { kind: "line"; id: string; line: InvoiceLine };

export function InvoiceDetail({
  entity,
  invoice,
  pages,
  total,
  categories,
  dateFormat,
  active,
  isLoading,
  isFetchingNextPage,
  hasNextPage,
  onLoadOlder,
  onBack,
  onDeleteInvoice,
  onAddLine,
  onRemoveLine,
}: {
  entity: Entity | null;
  invoice: Invoice | null;
  pages: InvoiceLinePage[];
  total: number;
  categories: Category[];
  dateFormat: DateFormat;
  active: boolean;
  isLoading: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  onLoadOlder: () => void;
  onBack: () => void;
  onDeleteInvoice: () => void;
  onAddLine: (input: NewLineInput) => Promise<void>;
  onRemoveLine: (id: number) => Promise<void>;
}) {
  const lines = useMemo(() => pages.flatMap((page) => page.lines).reverse(), [pages]);
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );

  const groups = useMemo(() => {
    const result: Array<{ date: string; lines: InvoiceLine[] }> = [];
    for (const line of lines) {
      const date = line.created_at.slice(0, 10);
      let group = result.at(-1);
      if (!group || group.date !== date) {
        group = { date, lines: [] };
        result.push(group);
      }
      group.lines.push(line);
    }
    return result;
  }, [lines]);

  const rows = useMemo<LineRow[]>(
    () =>
      groups.flatMap((group) => [
        { kind: "divider" as const, id: `divider-${group.date}`, label: formatDate(group.date, dateFormat) },
        ...group.lines.map(
          (line): LineRow => ({ kind: "line", id: `line-${line.id}`, line }),
        ),
      ]),
    [groups, dateFormat],
  );

  return (
    <section
      className={cn("flex min-h-0 min-w-0 flex-1 flex-col bg-background", !active && "max-lg:hidden")}
    >
      <div className={headerClass}>
        <Button variant="ghost" size="icon" aria-label="Back to invoices" onClick={onBack}>
          <BackIcon />
        </Button>
        {entity && <AvatarForEntity entity={entity} />}
        <div className="min-w-0 flex-1">
          <div className={cn(headerTitleClass, "truncate")}>
            {entity?.name ?? "Entity"}
            {invoice && (
              <Badge variant="secondary" className="ms-2 align-middle font-normal">
                {invoice.code}
              </Badge>
            )}
          </div>
          <div className={headerSubClass}>
            Spent: <span className="text-danger">{formatAmount(total)}</span>
          </div>
        </div>
        {invoice && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete invoice"
            title="Delete invoice"
            onClick={onDeleteInvoice}
          >
            <Trash2Icon className="text-danger" />
          </Button>
        )}
      </div>

      {hasNextPage && (
        <div className="shrink-0 border-b px-3 py-2 text-center">
          <Button variant="ghost" size="sm" onClick={onLoadOlder} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? "Loading…" : "Load older lines"}
          </Button>
        </div>
      )}

      {!isLoading && lines.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <EmptyPanel
            text="No lines yet — add a category, price and description below"
            icon={<ReceiptTextIcon strokeWidth={1} className="size-[90px]" />}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 py-2">
          <ListGrid
            rows={rows}
            getRowId={(row) => row.id}
            rowHeight={(row) => (row.kind === "divider" ? 28 : 82)}
            autoScrollToBottom
            scrollKey={invoice?.id ?? "none"}
            renderRow={(row) => {
              if (row.kind === "divider") {
                return (
                  <div className="relative my-4 mb-2 flex h-3 items-center justify-center">
                    <span className="absolute inset-x-0 top-1/2 h-px bg-divider-accent" />
                    <span className="relative rounded-[3px] bg-primary px-[14px] py-[2px] text-[8px] text-primary-foreground">
                      {row.label}
                    </span>
                  </div>
                );
              }
              const line = row.line;
              const category = line.category_id === null ? null : categoryById.get(line.category_id);
              const tone = category?.color || "var(--bar-red)";
              return (
                <div className="group flex w-full items-center justify-end gap-2 px-3 py-1">
                  <div
                    className="relative max-w-[82%] rounded-xl bg-[linear-gradient(var(--surface-raised),var(--surface-sunken))] px-3 py-2 shadow-card rounded-be-[4px]"
                    style={{ "--tone": tone } as CSSProperties}
                  >
                    <div className="flex items-baseline justify-between gap-6">
                      <span className="text-lg tabular-nums text-danger">
                        −{formatAmount(line.amount_minor)}
                      </span>
                      <span className="text-[8px] text-muted-foreground">
                        {formatTime(line.created_at)}
                      </span>
                    </div>
                    <div className="mx-[-12px] my-1.5 h-[3px] bg-[linear-gradient(90deg,var(--tone),transparent_92%)]" />
                    <div className="flex items-center gap-1.5">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: tone }}
                        aria-hidden="true"
                      />
                      {category?.emoji && (
                        <span className="text-[10px] leading-none" aria-hidden="true">
                          {category.emoji}
                        </span>
                      )}
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {category?.name ?? "Other"}
                      </span>
                    </div>
                    <div
                      className="max-w-full overflow-hidden whitespace-pre-wrap break-words text-[10px] text-text-soft"
                      title={line.description}
                    >
                      {line.description}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label="Delete line"
                    title="Delete line"
                    onClick={() => onRemoveLine(line.id)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              );
            }}
          />
        </div>
      )}

      {invoice && <InvoiceLineComposer categories={categories} onAdd={onAddLine} />}
    </section>
  );
}
