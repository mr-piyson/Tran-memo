import { useMemo, type CSSProperties } from "react";
import {
  EllipsisVerticalIcon,
  InfoIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import { AvatarForEntity } from "@/features/entity/EntityAvatar";
import ListGrid from "@/components/shared/ListGrid";
import {
  EmptyPanel,
  fabClass,
  headerClass,
  headerSubClass,
  headerTitleClass,
  rowMetaClass,
} from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuList,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuList,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DateFormat, Entity, Invoice, InvoiceSummary } from "@/lib/db/store";
import { formatAmount } from "@/lib/format/money";
import { formatDate } from "@/lib/format/date";
import { cn } from "@/lib/utils";

export function InvoiceList({
  entity,
  invoices,
  summaries: invoiceSummaries,
  total,
  selectedId,
  dateFormat,
  active,
  desktopActive,
  onBack,
  onSelect,
  onNewInvoice,
  onEditInvoice,
  onDeleteInvoice,
  onDetailEntity,
  onEditEntity,
  onDeleteEntity,
}: {
  entity: Entity | null;
  invoices: Invoice[];
  summaries: InvoiceSummary[];
  total: number;
  selectedId: number | null;
  dateFormat: DateFormat;
  active: boolean;
  desktopActive: boolean;
  onBack: () => void;
  onSelect: (id: number) => void;
  onNewInvoice: () => void;
  onEditInvoice: (invoice: Invoice) => void;
  onDeleteInvoice: (invoice: Invoice) => void;
  onDetailEntity: (entity: Entity) => void;
  onEditEntity: (entity: Entity) => void;
  onDeleteEntity: () => void;
}) {
  const summaries = useMemo(
    () => new Map(invoiceSummaries.map((summary) => [summary.invoiceId, summary])),
    [invoiceSummaries],
  );

  return (
    <section
      className={cn(
        "relative flex min-h-0 w-full shrink-0 flex-col border-e lg:w-80",
        !active && "max-lg:hidden",
        !desktopActive && "lg:hidden",
      )}
    >
      <div className={headerClass}>
        <Button variant="ghost" size="icon" aria-label="Back to entities" onClick={onBack}>
          <BackIcon />
        </Button>
        {entity && <AvatarForEntity entity={entity} />}
        <div className="min-w-0 flex-1">
          <div className={cn(headerTitleClass, "truncate")}>{entity?.name ?? "Entity"}</div>
          <div className={headerSubClass}>
            Spent: <span className="text-danger">{formatAmount(total)}</span>
          </div>
        </div>
        {entity && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon" aria-label="Entity actions" title="Entity actions" />
              }
            >
              <EllipsisVerticalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuList>
                <DropdownMenuItem onClick={() => onDetailEntity(entity)}>
                  <InfoIcon />
                  Detail &amp; stats
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onEditEntity(entity)}>
                  <PencilIcon />
                  Edit entity
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={onDeleteEntity}>
                  <Trash2Icon />
                  Delete entity
                </DropdownMenuItem>
              </DropdownMenuList>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {!entity || invoices.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <EmptyPanel
            text={!entity ? "Select an entity to see its invoices" : "No invoices yet"}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 pb-24">
          <ListGrid
            rows={invoices}
            getRowId={(invoice) => String(invoice.id)}
            rowHeight={80}
            renderRow={(invoice) => {
              const summary = summaries.get(invoice.id);
              const tone = "var(--bar-red)";
              return (
                <div
                  className={cn(
                    "relative mx-0.5 cursor-pointer overflow-hidden bg-[linear-gradient(var(--surface-raised),var(--surface-sunken))] shadow-card hover:bg-[linear-gradient(var(--surface-raised-hover),var(--surface-raised))]",
                    selectedId === invoice.id && "outline-1 outline-primary-hover",
                  )}
                  style={{ "--tone": tone } as CSSProperties}
                >
                  <ContextMenu>
                    <ContextMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          className="h-auto w-full justify-start rounded-none p-3 text-start hover:bg-transparent"
                          aria-label={`Open ${invoice.label || invoice.code}`}
                          onClick={() => onSelect(invoice.id)}
                        />
                      }
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[15px]" title={invoice.label || "Invoice"}>
                            {invoice.label || "Invoice"}
                          </span>
                          <span
                            className={cn(rowMetaClass, "shrink-0")}
                            title={`Created ${invoice.created_at}`}
                          >
                            {formatDate(invoice.created_at, dateFormat)}
                          </span>
                        </span>
                        <span className="mt-1 flex items-center justify-between gap-2">
                          <span
                            className={cn(rowMetaClass, "truncate")}
                            title={`${invoice.code} · ${summary?.count ?? 0} lines`}
                          >
                            {invoice.code}
                            {` · ${summary?.count ?? 0} lines`}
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
                        <ContextMenuItem onClick={() => onEditInvoice(invoice)}>
                          <PencilIcon />
                          Edit invoice
                        </ContextMenuItem>
                        <ContextMenuItem variant="destructive" onClick={() => onDeleteInvoice(invoice)}>
                          <Trash2Icon />
                          Delete invoice
                        </ContextMenuItem>
                      </ContextMenuList>
                    </ContextMenuContent>
                  </ContextMenu>
                  <div className="h-[3px] bg-[linear-gradient(90deg,var(--tone,var(--bar-blue)),transparent_92%)]" />
                </div>
              );
            }}
          />
        </div>
      )}

      {entity && (
        <Button className={fabClass} aria-label="New invoice" onClick={onNewInvoice}>
          <span className="text-2xl leading-none">+</span>
        </Button>
      )}
    </section>
  );
}
