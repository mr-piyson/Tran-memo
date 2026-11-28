import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  FileUpIcon,
  LoaderCircleIcon,
  SearchIcon,
  TriangleAlertIcon,
  UsersIcon,
} from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import { EntityAvatar } from "@/features/entity/EntityAvatar";
import ListGrid from "@/components/shared/ListGrid";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { importVCardFile, loadContacts, type Contact } from "@/lib/contacts";

const pickerDialogClass =
  "fixed inset-0 top-0 start-0 z-[60] flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-background p-0 ring-0 sm:max-w-none";

/** Full-screen, virtualized contact list shown above the entity form. */
export default function ContactPickerDialog({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (contact: Contact) => void;
}) {
  const [query, setQuery] = useState("");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setMessage(null);
    void loadContacts()
      .then((source) => {
        if (cancelled) return;
        setContacts(source.contacts);
        setNativeError(source.nativeError);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setMessage(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return contacts.filter(
      (contact) =>
        !term ||
        contact.name.toLowerCase().includes(term) ||
        contact.phone.toLowerCase().includes(term) ||
        contact.email.toLowerCase().includes(term),
    );
  }, [contacts, query]);

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setLoading(true);
    setMessage(null);
    try {
      setContacts(await importVCardFile(file));
      setNativeError(null);
      setQuery("");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className={pickerDialogClass}>
        <div className="flex h-[52px] flex-none items-center gap-2 border-b px-2.5">
          <Button variant="ghost" size="icon-sm" aria-label="Back to entity" onClick={() => onOpenChange(false)}>
            <BackIcon />
          </Button>
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base font-bold">Contacts</DialogTitle>
            <DialogDescription className="text-[11px]">
              {loading ? "Loading…" : `${filtered.length} ${filtered.length === 1 ? "contact" : "contacts"}`}
            </DialogDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => fileInput.current?.click()}>
            <FileUpIcon />
            Import
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".vcf,text/vcard,text/x-vcard"
            className="hidden"
            aria-label="Import vCard contacts"
            onChange={(event) => void handleImport(event)}
          />
        </div>

        <div className="shrink-0 px-2 pt-2 pb-1.5">
          <div className="mx-auto flex h-9 w-full max-w-sm items-center gap-2 rounded-[10px] border-2 border-border-accent bg-panel px-2.5 text-text-soft">
            <SearchIcon className="size-[18px] shrink-0" />
            <Input
              type="search"
              aria-label="Search contacts"
              placeholder="Search name, phone or email"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-sm text-foreground shadow-none ring-0 placeholder:text-muted-foreground focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted-foreground">
            <LoaderCircleIcon className="size-5 animate-spin" />
            Loading contacts…
          </div>
        ) : message ? (
          <div className="mx-auto w-full max-w-sm px-2 py-4">
            <div className="flex items-start gap-2 rounded-[10px] border-2 border-danger bg-panel p-3 text-sm text-danger">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
              <span>{message}</span>
            </div>
          </div>
        ) : contacts.length === 0 ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <UsersIcon className="size-7 text-muted-foreground" />
            <p className="text-sm font-medium">No contacts yet</p>
            <p className="max-w-xs text-xs text-muted-foreground">
              On a phone, grant contacts access. On desktop, import a .vcf file from your address book.
            </p>
            <Button type="button" size="sm" onClick={() => fileInput.current?.click()}>
              <FileUpIcon />
              Import vCard
            </Button>
          </div>
        ) : (
          <>
            {nativeError && (
              <div className="mx-auto flex w-full max-w-sm items-start gap-2 px-2 pb-1.5 text-[11px] text-muted-foreground">
                <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                <span>Device contacts unavailable: {nativeError}</span>
              </div>
            )}
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No contacts found</p>
            ) : (
              <ListGrid
                rows={filtered}
                getRowId={(contact) => contact.id}
                rowHeight={56}
                className="mx-auto max-w-sm"
                renderRow={(contact) => (
                  <button
                    type="button"
                    className="flex h-full w-full items-center gap-2.5 px-2.5 text-start"
                    onClick={() => {
                      onSelect(contact);
                      onOpenChange(false);
                    }}
                  >
                    <EntityAvatar emoji="💬" size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{contact.name}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        {contact.phone}
                      </span>
                    </span>
                  </button>
                )}
              />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
