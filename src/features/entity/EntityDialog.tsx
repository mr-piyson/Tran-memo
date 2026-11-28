import { useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  MailIcon,
  PhoneIcon,
  TagIcon,
  UserRoundIcon,
  UsersIcon,
} from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import ContactPickerDialog from "@/features/entity/ContactPickerDialog";
import { EntityAvatar } from "@/features/entity/EntityAvatar";
import EmojiPicker from "@/components/shared/EmojiPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCreateEntity, useEntities, useUpdateEntity } from "@/hooks/use-entities";
import type { Contact } from "@/lib/contacts";
import type { Entity } from "@/lib/db/store";
import { invoicesRoute } from "@/app/router";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/store/ui";

const DEFAULT_EMOJI = "💬";
const fullScreenDialogClass =
  "fixed inset-0 top-0 start-0 z-50 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-card p-0 ring-0 sm:max-w-none";

type FieldName = "name" | "kind" | "phone" | "email" | "note";
type Values = Record<FieldName, string>;

const validation = {
  name: (value: string) => value.trim().length >= 2,
  kind: () => true,
  phone: (value: string) => !value.trim() || /^\+?[\d\s-]{8,15}$/.test(value.trim()),
  email: (value: string) => !value.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim()),
  note: () => true,
};

export default function EntityDialog() {
  const dialog = useUIStore((state) => state.dialog);
  const targetId = useUIStore((state) => state.dialogTargetId);
  const closeDialog = useUIStore((state) => state.closeDialog);
  const { data: entities } = useEntities();

  const open = dialog === "newEntity" || dialog === "editEntity";
  const target = entities?.find((entity) => entity.id === targetId) ?? null;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeDialog()}>
      {open && (!targetId || target) && (
        <EntityForm key={targetId ?? "new"} entity={target} onDone={closeDialog} />
      )}
    </Dialog>
  );
}

function EntityForm({ entity, onDone }: { entity: Entity | null; onDone: () => void }) {
  const [values, setValues] = useState<Values>({
    name: entity?.name ?? "",
    kind: entity?.kind ?? "",
    phone: entity?.phone ?? "",
    email: entity?.email ?? "",
    note: entity?.note ?? "",
  });
  const [emoji, setEmoji] = useState(entity?.emoji || DEFAULT_EMOJI);
  const [touched, setTouched] = useState<Record<FieldName, boolean>>({
    name: false,
    kind: false,
    phone: false,
    email: false,
    note: false,
  });
  const contactPickerOpen = useUIStore((state) => state.contactPickerOpen);
  const openContactPicker = useUIStore((state) => state.openContactPicker);
  const closeContactPicker = useUIStore((state) => state.closeContactPicker);
  const createEntity = useCreateEntity();
  const updateEntity = useUpdateEntity();
  const setError = useUIStore((state) => state.setError);
  const navigate = useNavigate();
  const saving = createEntity.isPending || updateEntity.isPending;

  function setValue(field: FieldName, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function chooseContact(contact: Contact) {
    setValues((current) => ({
      ...current,
      name: contact.name,
      phone: contact.phone,
      email: contact.email || current.email,
    }));
    setTouched((current) => ({ ...current, name: true, phone: true }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setTouched({ name: true, kind: true, phone: true, email: true, note: true });
    if (!(Object.keys(validation) as FieldName[]).every((field) => validation[field](values[field]))) {
      setError("Please fix the highlighted fields.");
      return;
    }
    setError(null);
    const input = {
      name: values.name.trim(),
      kind: values.kind.trim() || null,
      phone: values.phone.trim(),
      email: values.email.trim(),
      note: values.note.trim(),
      emoji,
    };
    try {
      if (entity) {
        await updateEntity.mutateAsync({ id: entity.id, patch: input });
      } else {
        const created = await createEntity.mutateAsync(input);
        void navigate({ to: invoicesRoute.to, params: { entityId: String(created.id) } });
      }
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <>
      <DialogContent showCloseButton={false} className={fullScreenDialogClass}>
        <div className="flex h-[52px] flex-none items-center gap-2 border-b px-2.5">
          <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={onDone}>
            <BackIcon />
          </Button>
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base font-bold">
              {entity ? "Edit entity" : "New entity"}
            </DialogTitle>
          </div>
        </div>

        <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-2">
            <div className="mx-auto flex w-full max-w-sm flex-col gap-2 pb-2">
              <div className="rounded-[10px] bg-panel p-2.5">
                <div className="flex items-center gap-2.5">
                  <EmojiPicker
                    value={emoji}
                    onChange={setEmoji}
                    trigger={(open) => (
                      <button
                        type="button"
                        aria-label="Change avatar"
                        onClick={open}
                        className="shrink-0 rounded-full"
                      >
                        <EntityAvatar emoji={emoji} size="sm" className="size-10 text-[42px]" />
                      </button>
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{values.name.trim() || "Name your entity"}</div>
                    <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {values.kind.trim() || "Customer, project, supplier — you decide"}
                    </div>
                  </div>
                  <Button type="button" variant="secondary" size="xs" onClick={openContactPicker}>
                    <UsersIcon />
                    Contacts
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-[10px] bg-panel p-2">
                <FormField
                  id={entity ? "edit-entity-name" : "entity-name"}
                  label="Name"
                  icon={<UserRoundIcon />}
                  placeholder="Name"
                  value={values.name}
                  maxLength={60}
                  invalid={touched.name && !validation.name(values.name)}
                  onChange={(value) => setValue("name", value)}
                  onBlur={() => setTouched((current) => ({ ...current, name: true }))}
                />
                <FormField
                  id={entity ? "edit-entity-kind" : "entity-kind"}
                  label="Type (optional)"
                  icon={<TagIcon />}
                  placeholder="Customer, project, supplier…"
                  value={values.kind}
                  maxLength={40}
                  invalid={false}
                  onChange={(value) => setValue("kind", value)}
                  onBlur={() => setTouched((current) => ({ ...current, kind: true }))}
                />
                <FormField
                  id={entity ? "edit-entity-phone" : "entity-phone"}
                  label="Phone (optional)"
                  icon={<PhoneIcon />}
                  type="tel"
                  inputMode="tel"
                  placeholder="Phone"
                  value={values.phone}
                  maxLength={30}
                  invalid={touched.phone && !validation.phone(values.phone)}
                  onChange={(value) => setValue("phone", value)}
                  onBlur={() => setTouched((current) => ({ ...current, phone: true }))}
                />
                <FormField
                  id={entity ? "edit-entity-email" : "entity-email"}
                  label="Email (optional)"
                  icon={<MailIcon />}
                  type="email"
                  inputMode="email"
                  placeholder="Email"
                  value={values.email}
                  maxLength={80}
                  invalid={touched.email && !validation.email(values.email)}
                  onChange={(value) => setValue("email", value)}
                  onBlur={() => setTouched((current) => ({ ...current, email: true }))}
                />
                <FormField
                  id={entity ? "edit-entity-note" : "entity-note"}
                  label="Notes (optional)"
                  icon={<UserRoundIcon />}
                  placeholder="Anything worth remembering"
                  value={values.note}
                  maxLength={240}
                  invalid={false}
                  onChange={(value) => setValue("note", value)}
                  onBlur={() => setTouched((current) => ({ ...current, note: true }))}
                />
              </div>
            </div>
          </div>

          <div className="mx-auto mb-4 flex w-full max-w-sm shrink-0 gap-2 px-2 pt-1.5 pb-[var(--safe-area-inset-bottom)]">
            <Button
              type="button"
              variant="secondary"
              className="h-9 flex-1 rounded-[10px] border-2 border-foreground/50 text-sm"
              onClick={onDone}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-9 flex-1 rounded-[10px] border-2 border-primary-hover bg-primary-hover text-sm text-primary-foreground"
              disabled={saving}
            >
              {entity ? "Save changes" : "Create entity"}
            </Button>
          </div>
        </form>
      </DialogContent>

      <ContactPickerDialog
        open={contactPickerOpen}
        onOpenChange={(next) => (next ? openContactPicker() : closeContactPicker())}
        onSelect={chooseContact}
      />
    </>
  );
}

function FormField({
  id,
  label,
  icon,
  value,
  onChange,
  onBlur,
  placeholder,
  type = "text",
  inputMode,
  maxLength,
  invalid,
}: {
  id: string;
  label: string;
  icon: ReactNode;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  placeholder: string;
  type?: string;
  inputMode?: "text" | "tel" | "email";
  maxLength?: number;
  invalid: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex h-[42px] items-center gap-2 rounded-[10px] border-2 border-input bg-secondary px-2.5 text-muted-foreground transition-colors focus-within:border-primary-hover",
        invalid && "border-danger focus-within:border-danger",
      )}
    >
      <span className="grid size-[18px] shrink-0 place-items-center [&_svg]:size-[18px]">{icon}</span>
      <span className="sr-only">{label}</span>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        maxLength={maxLength}
        aria-label={label}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-[15px] text-foreground shadow-none ring-0 placeholder:text-muted-foreground focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
      />
    </label>
  );
}
