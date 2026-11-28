import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  EllipsisVerticalIcon,
  PencilIcon,
  ReceiptTextIcon,
  Share2Icon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import { AvatarForEntity } from "@/features/entity/EntityAvatar";
import { InvoiceLineComposer, type NewLineInput } from "@/features/invoice/InvoiceLineComposer";
import { ShareInvoiceDialog } from "@/features/invoice/ShareInvoiceDialog";
import ListGrid from "@/components/shared/ListGrid";
import {
  EmptyPanel,
  headerClass,
  headerSubClass,
  headerTitleClass,
} from "@/components/shared/panel";
import { Badge } from "@/components/ui/badge";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  Category,
  DateFormat,
  Entity,
  Invoice,
  InvoiceLine,
  InvoiceLinePage,
} from "@/lib/db/store";
import { formatDate, formatTime } from "@/lib/format/date";
import { csvAmount, formatAmount, parseAmount } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/store/ui";

interface LineSection {
  key: string;
  id: string;
  name: string;
  emoji: string;
  color: string;
  count: number;
  total: number;
  lines: InvoiceLine[];
}

type LineRow =
  | { kind: "section"; id: string; section: LineSection }
  | { kind: "line"; id: string; line: InvoiceLine };

interface LineDraft {
  id: number;
  description: string;
  amount: string;
  categoryId: number | null;
}

export interface LineUpdate {
  id: number;
  description: string;
  amountMinor: number;
  categoryId: number | null;
}

interface LineAction {
  key: string;
  label: string;
  icon: ReactNode;
  destructive?: boolean;
  onClick: () => void;
}

/** Matches the exit animation on a deleted row. */
const REMOVE_DELAY_MS = 150;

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
  onEditInvoice,
  onDeleteInvoice,
  onAddLine,
  onUpdateLine,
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
  onEditInvoice: () => void;
  onDeleteInvoice: () => void;
  onAddLine: (input: NewLineInput) => Promise<void>;
  onUpdateLine: (input: LineUpdate) => Promise<void>;
  onRemoveLine: (id: number) => Promise<void>;
}) {
  // Pages are newest-first; reverse once so each category section reads oldest
  // to newest, like a notes thread.
  const lines = useMemo(() => pages.flatMap((page) => page.lines).reverse(), [pages]);
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );

  const sections = useMemo<LineSection[]>(() => {
    const byKey = new Map<string, InvoiceLine[]>();
    for (const line of lines) {
      const key = line.category_id === null ? "other" : `cat-${line.category_id}`;
      const bucket = byKey.get(key) ?? [];
      bucket.push(line);
      byKey.set(key, bucket);
    }
    // Category settings order first, "Other" always last.
    const keys = [...categories.map((category) => `cat-${category.id}`), "other"];
    return keys.flatMap((key) => {
      const bucket = byKey.get(key) ?? [];
      if (bucket.length === 0) return [];
      const category = key === "other" ? null : categoryById.get(Number(key.slice(4))) ?? null;
      return [
        {
          key,
          id: `section-${key}`,
          name: category?.name ?? "Other",
          emoji: category?.emoji ?? "",
          color: category?.color || "var(--primary)",
          count: bucket.length,
          total: bucket.reduce((sum, line) => sum + line.amount_minor, 0),
          lines: bucket,
        },
      ];
    });
  }, [lines, categories, categoryById]);

  const rows = useMemo<LineRow[]>(
    () =>
      sections.flatMap((section) => [
        { kind: "section" as const, id: section.id, section },
        ...section.lines.map(
          (line): LineRow => ({ kind: "line" as const, id: `line-${line.id}`, line }),
        ),
      ]),
    [sections],
  );

  const [draft, setDraft] = useState<LineDraft | null>(null);
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [jump, setJump] = useState<{ key: string; lineId: number; stamp: number } | null>(null);
  const previousCount = useRef(lines.length);
  const focusEditor = useCallback((node: HTMLTextAreaElement | null) => {
    node?.focus();
  }, []);
  const requestConfirm = useUIStore((state) => state.requestConfirm);

  // A new line can land in any section, so reveal that section instead of the
  // bottom of the list, and give the new row a brief entrance highlight.
  useEffect(() => {
    if (lines.length > previousCount.current) {
      const newest = lines.at(-1);
      if (newest) {
        const key = newest.category_id === null ? "other" : `cat-${newest.category_id}`;
        setJump({ key, lineId: newest.id, stamp: Date.now() });
      }
    }
    previousCount.current = lines.length;
  }, [lines]);

  function beginEdit(line: InvoiceLine) {
    setJump(null);
    setEditError("");
    setDraft({
      id: line.id,
      description: line.description,
      amount: csvAmount(line.amount_minor),
      categoryId: line.category_id,
    });
  }

  async function saveEdit() {
    if (!draft || saving) return;
    const amountMinor = parseAmount(draft.amount);
    const description = draft.description.trim();
    if (!description || amountMinor === null) {
      setEditError("Enter a description and an amount above zero.");
      return;
    }
    setSaving(true);
    setEditError("");
    try {
      await onUpdateLine({
        id: draft.id,
        description,
        amountMinor,
        categoryId: draft.categoryId,
      });
      setDraft(null);
    } catch (cause) {
      setEditError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function removeLine(id: number) {
    if (removingId !== null) return;
    setJump(null);
    if (draft?.id === id) setDraft(null);
    setRemovingId(id);
    await new Promise<void>((resolve) => setTimeout(resolve, REMOVE_DELAY_MS));
    try {
      await onRemoveLine(id);
    } finally {
      setRemovingId(null);
    }
  }

  function requestDeleteLine(line: InvoiceLine) {
    requestConfirm({
      title: "Delete this line?",
      description: `“${line.description || "This line"}” moves to Trash and can be restored there.`,
      confirmLabel: "Delete line",
      onConfirm: () => removeLine(line.id),
    });
  }

  // The ellipsis button and right-click/long-press share the same actions.
  function lineActions(line: InvoiceLine, editing: boolean): LineAction[] {
    return [
      editing
        ? {
            key: "cancel",
            label: "Cancel edit",
            icon: <XIcon />,
            onClick: () => setDraft(null),
          }
        : {
            key: "edit",
            label: "Edit line",
            icon: <PencilIcon />,
            onClick: () => beginEdit(line),
          },
      {
        key: "delete",
        label: "Delete line",
        icon: <Trash2Icon />,
        destructive: true,
        onClick: () => requestDeleteLine(line),
      },
    ];
  }

  function actionsMenu(line: InvoiceLine, editing: boolean) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Line actions"
              title="Line actions"
            />
          }
        >
          <EllipsisVerticalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuList>
            {lineActions(line, editing).map((action) => (
              <DropdownMenuItem
                key={action.key}
                variant={action.destructive ? "destructive" : "default"}
                onClick={action.onClick}
              >
                {action.icon}
                {action.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuList>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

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
            {entity?.name ?? "No entity selected"}
            {invoice && (
              <Badge variant="secondary" className="ms-2 align-middle font-normal">
                {invoice.code}
              </Badge>
            )}
          </div>
          <div className={headerSubClass}>
            {invoice ? (
              <>
                Spent: <span className="text-danger">{formatAmount(total)}</span>
              </>
            ) : (
              "No invoice selected"
            )}
          </div>
        </div>
        {invoice && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Invoice actions"
                  title="Invoice actions"
                />
              }
            >
              <EllipsisVerticalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuList>
                <DropdownMenuItem onClick={onEditInvoice}>
                  <PencilIcon />
                  Edit invoice
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShareOpen(true)}>
                  <Share2Icon />
                  Share invoice
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={onDeleteInvoice}>
                  <Trash2Icon />
                  Delete invoice
                </DropdownMenuItem>
              </DropdownMenuList>
            </DropdownMenuContent>
          </DropdownMenu>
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
            text={
              invoice
                ? "No lines yet — add a category, price and description below"
                : "Select an invoice to see its lines"
            }
            icon={<ReceiptTextIcon strokeWidth={1} className="size-[90px]" />}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 py-1">
          <ListGrid
            rows={rows}
            getRowId={(row) => row.id}
            rowHeight={(row) =>
              row.kind === "section"
                ? 32
                : draft?.id === row.line.id
                  ? editError
                    ? 168
                    : 148
                  : 76
            }
            scrollKey={jump?.stamp ?? invoice?.id ?? "none"}
            scrollToKey={jump ? `section-${jump.key}` : undefined}
            renderRow={(row) => {
              if (row.kind === "section") {
                const { section } = row;
                return (
                  <div className="flex w-full items-center gap-2 px-3 pt-3 pb-1">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: section.color }}
                      aria-hidden="true"
                    />
                    {section.emoji && (
                      <span className="text-xs leading-none" aria-hidden="true">
                        {section.emoji}
                      </span>
                    )}
                    <span className="min-w-0 truncate text-xs font-semibold">{section.name}</span>
                    <span className="ms-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">
                      {section.count} · {formatAmount(section.total)}
                    </span>
                  </div>
                );
              }

              const line = row.line;
              if (draft?.id === line.id) {
                return (
                  <div className="w-full px-3 py-1">
                    <div className="flex w-full animate-in flex-col gap-1.5 rounded-[10px] border-2 border-primary/40 bg-card p-2 duration-150 fade-in-0 slide-in-from-top-1">
                      {/* One row: category + price that fills the remaining width + actions. */}
                      <div className="flex items-center gap-1.5">
                        <Select
                          value={draft.categoryId === null ? "other" : String(draft.categoryId)}
                          onValueChange={(value) =>
                            setDraft({
                              ...draft,
                              categoryId: value === "other" ? null : Number(value),
                            })
                          }
                        >
                          <SelectTrigger aria-label="Line category" className="h-8 max-w-[38%]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent align="start">
                            <SelectGroup>
                              <SelectItem value="other">Other</SelectItem>
                              {categories
                                .filter((item) => !item.archived)
                                .map((item) => (
                                  <SelectItem key={item.id} value={String(item.id)}>
                                    {item.emoji && (
                                      <span className="text-sm leading-none" aria-hidden="true">
                                        {item.emoji}
                                      </span>
                                    )}
                                    {item.name}
                                  </SelectItem>
                                ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        <Input
                          aria-label="Amount in BD"
                          type="number"
                          min="0.001"
                          step="0.001"
                          inputMode="decimal"
                          value={draft.amount}
                          onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
                          className="h-8 min-w-0 flex-1 text-end tabular-nums"
                        />
                        <span className="shrink-0 text-[10px] text-muted-foreground">BD</span>
                        {actionsMenu(line, true)}
                      </div>
                      <textarea
                        ref={focusEditor}
                        rows={2}
                        maxLength={240}
                        aria-label="Line description"
                        value={draft.description}
                        onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") setDraft(null);
                          if (event.key === "Enter" && !event.shiftKey) {
                            event.preventDefault();
                            void saveEdit();
                          }
                        }}
                        className="w-full resize-none rounded-md border border-input bg-transparent p-1.5 text-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring"
                      />
                      {editError && <p className="text-[10px] text-danger">{editError}</p>}
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
                          Cancel
                        </Button>
                        <Button size="sm" onClick={() => void saveEdit()} disabled={saving}>
                          {saving ? "Saving…" : "Save"}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              }

              const isRemoving = removingId === line.id;
              const isNew = jump?.lineId === line.id;
              return (
                <div className="w-full px-3 py-1">
                  <ContextMenu>
                    <ContextMenuTrigger
                      className={cn(
                        "w-full rounded-[10px] border-2 border-surface-sunken bg-card px-3 py-2",
                        isNew && "animate-in fade-in-0 slide-in-from-bottom-2 duration-200",
                        isRemoving &&
                          "pointer-events-none animate-out fade-out-0 fill-mode-forwards slide-out-to-end-2 duration-150",
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="shrink-0 text-sm font-medium tabular-nums text-danger">
                          {formatAmount(line.amount_minor)}
                        </span>
                        <span
                          className="min-w-0 truncate text-xs text-text-soft"
                          title={line.description}
                        >
                          {line.description}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="text-[9px] text-muted-foreground">
                          {formatDate(line.created_at, dateFormat)} · {formatTime(line.created_at)}
                        </span>
                        {actionsMenu(line, false)}
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuList>
                        {lineActions(line, false).map((action) => (
                          <ContextMenuItem
                            key={action.key}
                            variant={action.destructive ? "destructive" : "default"}
                            onClick={action.onClick}
                          >
                            {action.icon}
                            {action.label}
                          </ContextMenuItem>
                        ))}
                      </ContextMenuList>
                    </ContextMenuContent>
                  </ContextMenu>
                </div>
              );
            }}
          />
        </div>
      )}

      {invoice && <InvoiceLineComposer categories={categories} onAdd={onAddLine} />}

      <ShareInvoiceDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        entity={entity}
        invoice={invoice}
        categories={categories}
        dateFormat={dateFormat}
      />
    </section>
  );
}
