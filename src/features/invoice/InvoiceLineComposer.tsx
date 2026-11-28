import { useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { SendIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Category } from "@/lib/db/store";
import { parseAmount } from "@/lib/format/money";

export interface NewLineInput {
  categoryId: number | null;
  description: string;
  amountMinor: number;
}

const OTHER = "other";

export function InvoiceLineComposer({
  categories,
  onAdd,
}: {
  categories: Category[];
  onAdd: (input: NewLineInput) => Promise<void>;
}) {
  const [category, setCategory] = useState(OTHER);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const active = categories.find((item) => String(item.id) === category && !item.archived);
  const tone = active?.color || "var(--bar-red)";

  function clear() {
    setAmount("");
    setDescription("");
    setError("");
  }

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (sending) return;
    const amountMinor = parseAmount(amount);
    if (amountMinor === null) {
      setError("Enter an amount greater than zero.");
      return;
    }
    const text = description.trim() || active?.name || "Other";
    setSending(true);
    setError("");
    try {
      await onAdd({
        categoryId: active?.id ?? null,
        description: text,
        amountMinor,
      });
      clear();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="shrink-0">
      <div
        className="mx-3 mb-3 flex-none overflow-hidden rounded-xl bg-card shadow-card"
        style={{ "--tone": tone, "--bar": tone } as CSSProperties}
      >
        <div className="flex items-center gap-2 px-2.5 pt-2">
          <Select value={category} onValueChange={(value) => setCategory(value ?? OTHER)}>
            <SelectTrigger aria-label="Line category" className="h-8 max-w-[45%]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start">
              <SelectGroup>
                <SelectItem value={OTHER}>
                  <span className="size-2 rounded-full bg-muted-foreground/60" />
                  Other
                </SelectItem>
                {categories
                  .filter((item) => !item.archived)
                  .map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.emoji ? (
                        <span className="text-sm leading-none">{item.emoji}</span>
                      ) : (
                        <span
                          className="size-2 rounded-full bg-muted-foreground/60"
                          style={item.color ? { backgroundColor: item.color } : undefined}
                        />
                      )}
                      {item.name}
                    </SelectItem>
                  ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Input
            className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-end text-lg text-[var(--tone)] shadow-none ring-0 placeholder:text-muted-foreground focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
            type="number"
            min="0.001"
            step="0.001"
            inputMode="decimal"
            aria-label="Amount in BD"
            placeholder="0.000"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-2 px-2.5 pt-1.5 pb-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Clear"
            title="Clear"
            onClick={clear}
          >
            <XIcon />
          </Button>
          <textarea
            rows={1}
            maxLength={240}
            aria-label="Description"
            placeholder="Description — Enter to add, Shift+Enter for a new line"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            onKeyDown={handleKeyDown}
            className="max-h-24 min-h-6 min-w-0 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            aria-label="Add line"
            title="Add line"
            disabled={sending}
          >
            <SendIcon style={{ color: tone }} />
          </Button>
        </div>
      </div>
      {error && <p className="px-4 pb-2 text-xs text-danger">{error}</p>}
    </form>
  );
}
