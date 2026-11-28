import { LoaderCircleIcon } from "lucide-react";
import { useEntityReport } from "@/hooks/use-reports";
import { formatAmount } from "@/lib/format/money";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[9px] border-2 border-surface-sunken bg-card px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-medium tabular-nums">{value}</div>
    </div>
  );
}

export function EntityStats({ entityId }: { entityId: number }) {
  const { data, isLoading } = useEntityReport(entityId);

  if (isLoading || !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
        <LoaderCircleIcon className="size-4 animate-spin" />
        Loading stats…
      </div>
    );
  }

  const max = Math.max(1, ...data.byCategory.map((row) => row.total));
  return (
    <div className="flex flex-col gap-2 px-3.5">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Spent" value={formatAmount(data.total)} />
        <Stat label="Lines" value={String(data.count)} />
        <Stat label="Invoices" value={String(data.invoiceCount)} />
      </div>
      {data.byCategory.length > 0 && (
        <div className="rounded-[9px] border-2 border-surface-sunken bg-card p-3">
          <div className="mb-2 text-[10px] uppercase tracking-wide text-muted-foreground">
            By category
          </div>
          <div className="flex flex-col gap-2">
            {data.byCategory.slice(0, 5).map((row) => (
              <div key={row.categoryId ?? "other"} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="truncate">{row.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatAmount(row.total)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${(row.total / max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
