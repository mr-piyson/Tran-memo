import { useEffect, useMemo, useState } from "react";
import { FileTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getStore,
  type Category,
  type DateFormat,
  type Entity,
  type Invoice,
  type InvoiceLine,
} from "@/lib/db/store";
import {
  INVOICE_SHARE_FORMATS,
  invoiceShareText,
  type InvoiceShareFormat,
} from "@/lib/invoice-share";
import { invoicePdfBytes, invoicePdfFileName } from "@/lib/invoice-pdf";
import { sharePdf, shareText } from "@/lib/share";
import { cn } from "@/lib/utils";

export function ShareInvoiceDialog({
  open,
  onOpenChange,
  entity,
  invoice,
  categories,
  dateFormat,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entity: Entity | null;
  invoice: Invoice | null;
  categories: Category[];
  dateFormat: DateFormat;
}) {
  const [format, setFormat] = useState<InvoiceShareFormat>("pdf");
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState("");

  useEffect(() => {
    if (!open || !invoice) return;
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    setError("");
    setStatus("");
    getStore()
      .then((store) => store.listInvoiceLines(invoice.id))
      .then((rows) => {
        if (!cancelled) setLines(rows);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setLines([]);
          setLoadError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, invoice]);

  const preview = useMemo(
    () =>
      invoice
        ? invoiceShareText({ entity, invoice, lines, categories, dateFormat, format })
        : "",
    [entity, invoice, lines, categories, dateFormat, format],
  );

  useEffect(() => {
    if (!open || !invoice || format !== "pdf" || loading || loadError) {
      setPdf(null);
      setPdfLoading(false);
      setPdfError("");
      return;
    }
    let cancelled = false;
    setPdfLoading(true);
    setPdfError("");
    invoicePdfBytes({ entity, invoice, lines, categories, dateFormat, format })
      .then((bytes) => {
        if (!cancelled) setPdf(bytes);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setPdf(null);
          setPdfError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, invoice, format, loading, loadError, entity, lines, categories, dateFormat]);

  async function submit() {
    if (!invoice || saving || loading || loadError) return;
    if (format === "pdf" && pdfLoading) return;
    setSaving(true);
    setError("");
    try {
      const title = `${invoice.label?.trim() || invoice.code} — ${entity?.name ?? "Invoice"}`;
      let result: Awaited<ReturnType<typeof shareText>>;
      if (format === "pdf") {
        const bytes = pdf ?? (await invoicePdfBytes({ entity, invoice, lines, categories, dateFormat, format }));
        result = await sharePdf(title, invoicePdfFileName(invoice.code), bytes);
      } else {
        result = await shareText(title, preview);
      }

      if (result === "clipboard") {
        setStatus("Copied to clipboard — paste it wherever you like.");
      } else if (result === "download") {
        setStatus("PDF downloaded.");
      } else if (result === "cancelled") {
        setStatus("Share cancelled.");
      } else {
        onOpenChange(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  const hint = INVOICE_SHARE_FORMATS.find((item) => item.value === format)?.hint ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && invoice && (
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share invoice</DialogTitle>
            <DialogDescription>
              Pick a format, then share it with your device&apos;s share sheet.
            </DialogDescription>
          </DialogHeader>

          <Field>
            <FieldLabel>Format</FieldLabel>
            <Select value={format} onValueChange={(value) => setFormat(value as InvoiceShareFormat)}>
              <SelectTrigger aria-label="Share format" className="w-full justify-start">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start">
                <SelectGroup>
                  {INVOICE_SHARE_FORMATS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{hint}</p>
          </Field>

          <div className="flex min-h-0 min-w-0 flex-col gap-1.5">
            <span className="text-xs font-medium">Preview</span>
            {format === "pdf" ? (
              <div className="flex min-h-28 flex-col items-center justify-center gap-1 rounded-md border border-dashed p-3 text-center">
                <FileTextIcon className="size-8 text-muted-foreground" />
                <span className="text-xs font-medium">PDF invoice document</span>
                <span className="text-[11px] text-muted-foreground">
                  {pdfLoading
                    ? "Preparing…"
                    : pdfError
                      ? pdfError
                      : pdf
                        ? `${pdf.byteLength.toLocaleString()} bytes · ready to share`
                        : "Not ready"}
                </span>
              </div>
            ) : (
              <pre
                className={cn(
                  "max-h-40 w-full min-w-0 max-w-full overflow-x-hidden overflow-y-auto rounded-md bg-muted p-2 text-[11px] whitespace-pre-wrap",
                  format === "csv" ? "break-all" : "break-words",
                )}
              >
                {loading ? "Loading lines…" : loadError ? "Lines could not be loaded." : preview}
              </pre>
            )}
          </div>

          {loadError && <p className="text-xs text-danger">{loadError}</p>}
          {error && <p className="text-xs text-danger">{error}</p>}
          {status && <p className="text-xs text-muted-foreground">{status}</p>}

          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              onClick={() => void submit()}
              disabled={loading || saving || pdfLoading || Boolean(loadError)}
            >
              {saving
                ? "Sharing…"
                : loading
                  ? "Loading…"
                  : pdfLoading
                    ? "Preparing…"
                    : format === "pdf"
                      ? "Share PDF"
                      : "Share"}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
