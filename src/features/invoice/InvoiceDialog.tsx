import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useCreateInvoice,
  useInvoices,
  useRenameInvoice,
} from "@/hooks/use-invoices";
import { useEntities } from "@/hooks/use-entities";
import { invoiceRoute } from "@/app/router";
import { useUIStore } from "@/store/ui";

export default function InvoiceDialog({ entityId }: { entityId: number | null }) {
  const dialog = useUIStore((state) => state.dialog);
  const targetId = useUIStore((state) => state.dialogTargetId);
  const closeDialog = useUIStore((state) => state.closeDialog);
  const { data: invoices } = useInvoices(entityId);
  const { data: entities } = useEntities();

  const open = (dialog === "newInvoice" || dialog === "editInvoice") && entityId !== null;
  const target = invoices?.find((invoice) => invoice.id === targetId) ?? null;
  const entityName = entities?.find((entity) => entity.id === entityId)?.name ?? "this entity";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeDialog()}>
      {open && entityId !== null && (!targetId || target) && (
        <InvoiceForm
          key={targetId ?? "new"}
          entityId={entityId}
          invoice={target}
          entityName={entityName}
          onDone={closeDialog}
        />
      )}
    </Dialog>
  );
}

function InvoiceForm({
  entityId,
  invoice,
  entityName,
  onDone,
}: {
  entityId: number;
  invoice: { id: number; code: string; label: string | null } | null;
  entityName: string;
  onDone: () => void;
}) {
  const [label, setLabel] = useState(invoice?.label ?? "");
  const createInvoice = useCreateInvoice(entityId);
  const renameInvoice = useRenameInvoice();
  const setError = useUIStore((state) => state.setError);
  const navigate = useNavigate();
  const saving = createInvoice.isPending || renameInvoice.isPending;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    try {
      if (invoice) {
        await renameInvoice.mutateAsync({ id: invoice.id, label: label.trim() });
      } else {
        const created = await createInvoice.mutateAsync(label.trim() || null);
        void navigate({
          to: invoiceRoute.to,
          params: { entityId: String(entityId), invoiceId: String(created.id) },
        });
      }
      onDone();
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{invoice ? "Edit invoice" : "New invoice"}</DialogTitle>
        <DialogDescription>
          {invoice
            ? `Update the label for ${invoice.code}.`
            : `Adds the next global code (for example IN-00002) to ${entityName}.`}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={invoice ? "edit-invoice-label" : "invoice-label"}>
              Label (optional)
            </FieldLabel>
            <Input
              id={invoice ? "edit-invoice-label" : "invoice-label"}
              type="text"
              maxLength={60}
              autoFocus
              placeholder="e.g. July 2026"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
          <Button type="submit" disabled={saving}>
            {invoice ? "Save changes" : "Create invoice"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
