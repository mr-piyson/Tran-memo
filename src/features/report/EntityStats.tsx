import { useState } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCategories } from "@/hooks/use-categories";
import { useEntityReport } from "@/hooks/use-reports";
import { formatAmount } from "@/lib/format/money";
import { cn } from "@/lib/utils";

function Stat({
  className,
  label,
  value,
}: {
  className?: string;
  label: string;
  value: string;
}) {
  return (
    <div className={cn("min-w-0 rounded-[9px] border-2 border-surface-sunken bg-card px-3 py-2", className)}>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate text-sm font-medium tabular-nums" title={value}>
        {value}
      </div>
    </div>
  );
}

export function EntityStats({ entityId }: { entityId: number }) {
  const { data, isLoading } = useEntityReport(entityId);
  const { data: categories = [] } = useCategories();
  const [expanded, setExpanded] = useState(false);

  if (isLoading || !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
        <LoaderCircleIcon className="size-4 animate-spin" />
        Loading stats…
      </div>
    );
  }

  const max = Math.max(1, ...data.byCategory.map((row) => row.total));
  const styleById = new Map(
    categories.map((category) => [
      category.id,
      { emoji: category.emoji || "", color: category.color || "" },
    ]),
  );
  const rows = expanded ? data.byCategory : data.byCategory.slice(0, 5);

  return (
    <div className="flex flex-col gap-2 px-3.5">
      <div className="grid grid-cols-2 gap-2">
        <Stat className="col-span-2" label="Spent" value={formatAmount(data.total)} />
        <Stat label="Lines" value={String(data.count)} />
        <Stat label="Invoices" value={String(data.invoiceCount)} />
      </div>
      {data.byCategory.length > 0 && (
        <div className="min-w-0 rounded-[9px] border-2 border-surface-sunken bg-card p-3">
          <div className="mb-2 text-[10px] uppercase tracking-wide text-muted-foreground">
            By category
          </div>
          <div className="flex flex-col gap-2">
            {rows.map((row) => {
              const style = row.categoryId === null ? undefined : styleById.get(row.categoryId);
              return (
                <div key={row.categoryId ?? "other"} className="flex min-w-0 flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-2 text-[11px]">
                    <span className="flex min-w-0 items-center gap-1.5">
                      {style?.emoji && (
                        <span className="shrink-0 leading-none" aria-hidden="true">
                          {style.emoji}
                        </span>
                      )}
                      <span className="truncate">{row.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatAmount(row.total)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{
                        width: `${(row.total / max) * 100}%`,
                        backgroundColor: style?.color || undefined,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {data.byCategory.length > 5 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2 w-full"
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "Show less" : `Show ${data.byCategory.length - 5} more`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
