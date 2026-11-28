import { DownloadIcon, InfoIcon, PencilIcon, ReceiptTextIcon, Trash2Icon } from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import { EntityAvatar } from "@/features/entity/EntityAvatar";
import { EntityStats } from "@/features/report/EntityStats";
import {
  EmptyPanel,
  headerClass,
  headerSubClass,
  headerTitleClass,
} from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { useEntityLines } from "@/hooks/use-reports";
import type { DateFormat, Entity, ExportedLine } from "@/lib/db/store";
import { formatDate } from "@/lib/format/date";
import { csvAmount, formatAmount } from "@/lib/format/money";
import { cn } from "@/lib/utils";

function downloadCsv(rows: ExportedLine[], entityName: string) {
  const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const lines = [
    "Invoice,Description,Category,Amount (BD),Date",
    ...rows.map((row) =>
      [
        cell(row.code),
        cell(row.description),
        cell(row.category),
        csvAmount(row.amountMinor),
        cell(row.created_at.slice(0, 10)),
      ].join(","),
    ),
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${entityName.replace(/[^\w-]+/g, "-").toLowerCase() || "entity"}-lines.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function EntityDetail({
  entity,
  total,
  dateFormat,
  active,
  desktopActive,
  onClose,
  onEditEntity,
  onDeleteEntity,
}: {
  entity: Entity | null;
  total: number;
  dateFormat: DateFormat;
  active: boolean;
  desktopActive: boolean;
  onClose: () => void;
  onEditEntity: (entity: Entity) => void;
  onDeleteEntity: (entity: Entity) => void;
}) {
  const { data: lines } = useEntityLines(entity?.id ?? null);

  return (
    <section
      className={cn(
        "relative flex min-h-0 w-full shrink-0 flex-col border-s lg:w-80",
        !active && "max-lg:hidden",
        !desktopActive && "lg:hidden",
      )}
    >
      <div className={headerClass}>
        <Button variant="ghost" size="icon" aria-label="Back" onClick={onClose}>
          <BackIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={cn(headerTitleClass, "truncate")}>Entity detail</div>
          <div className={cn(headerSubClass, "truncate")}>{entity?.name ?? "—"}</div>
        </div>
      </div>

      {!entity ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <EmptyPanel text="No entity selected" />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-auto pb-4">
          <div className="flex items-center gap-5 px-6 pt-5 pb-7">
            <EntityAvatar emoji={entity.emoji} size="lg" className="size-[76px]" />
            <div className="min-w-0">
              <div className="text-[26px] leading-tight">{entity.name}</div>
              {entity.kind && (
                <div className="mt-0.5 text-xs text-muted-foreground">{entity.kind}</div>
              )}
              <div className="mt-1 text-sm tabular-nums text-danger">{formatAmount(total)}</div>
            </div>
          </div>

          <EntityStats entityId={entity.id} />

          <div className="mt-4 flex flex-col gap-2 px-3.5">
            <DetailRow icon={<ReceiptTextIcon />} label="Created" value={formatDate(entity.created_at, dateFormat)} />
            <DetailRow icon={<InfoIcon />} label="Email" value={entity.email || "—"} />
            <DetailRow icon={<span className="text-[15px] leading-none">☎</span>} label="Phone" value={entity.phone || "—"} />
            {entity.note && <DetailRow icon={<InfoIcon />} label="Notes" value={entity.note} />}
          </div>

          <div className="mt-auto grid grid-cols-2 gap-2 px-3 pt-4">
            <Button
              variant="secondary"
              className="h-[38px] rounded-[9px] border-2 border-border-strong"
              disabled={!lines?.length}
              onClick={() => lines && downloadCsv(lines, entity.name)}
            >
              <DownloadIcon />
              Export CSV
            </Button>
            <Button
              variant="ghost"
              className="h-[38px] rounded-[9px] border-2 border-primary-hover text-primary-hover"
              onClick={() => onEditEntity(entity)}
            >
              <PencilIcon />
              Edit
            </Button>
            <Button
              variant="destructive"
              className="col-span-2 h-[38px] rounded-[9px]"
              onClick={() => onDeleteEntity(entity)}
            >
              <Trash2Icon />
              Delete entity
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function DetailRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex min-h-[34px] overflow-hidden rounded-[9px] border-2 border-surface-sunken bg-card">
      <div className="flex w-[104px] flex-none items-center gap-2.5 bg-surface-sunken px-2.5 text-xs text-secondary-foreground">
        <span className="grid size-[15px] place-items-center text-secondary-foreground [&_svg]:size-[15px]">
          {icon}
        </span>
        <span>{label}</span>
      </div>
      <div
        className="flex min-w-0 flex-1 items-center justify-center gap-1.5 bg-card px-2 py-1.5 text-center text-xs break-words"
        title={value}
      >
        {value}
      </div>
    </div>
  );
}
