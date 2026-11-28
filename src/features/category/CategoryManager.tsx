import { useState, type FormEvent } from "react";
import { ArchiveIcon, PlusIcon, TagIcon, Trash2Icon, XIcon } from "lucide-react";
import EmojiPicker from "@/components/shared/EmojiPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from "@/hooks/use-categories";
import { useUIStore } from "@/store/ui";
import { cn } from "@/lib/utils";

/** Only the native colour input's placeholder value; empty means "no colour". */
const COLOR_PLACEHOLDER = "#8b5cf6";

function CategoryEmoji({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (emoji: string) => void;
  label: string;
}) {
  return (
    <EmojiPicker
      value={value}
      onChange={onChange}
      title="Choose category emoji"
      defaultEmoji=""
      defaultLabel="No emoji"
      trigger={(open) => (
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={label}
          title={label}
          onClick={open}
          className="shrink-0"
        >
          {value ? <span className="text-base leading-none">{value}</span> : <TagIcon />}
        </Button>
      )}
    />
  );
}

function CategoryColor({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (color: string) => void;
  label: string;
}) {
  return (
    <div className="flex shrink-0 items-center">
      <input
        type="color"
        aria-label={label}
        title={value ? label : `${label} (optional)`}
        value={value || COLOR_PLACEHOLDER}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "size-7 cursor-pointer rounded-full border border-input bg-transparent p-0.5",
          !value && "opacity-50",
        )}
      />
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Clear ${label}`}
          title={`Clear ${label}`}
          onClick={() => onChange("")}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}

export function CategoryManager() {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("");
  const [color, setColor] = useState("");
  const { data: categories = [] } = useCategories();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();
  const requestConfirm = useUIStore((state) => state.requestConfirm);
  const setError = useUIStore((state) => state.setError);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await createCategory.mutateAsync({ name: trimmed, emoji, color });
      setName("");
      setEmoji("");
      setColor("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  function remove(id: number, label: string) {
    requestConfirm({
      title: `Delete ${label}?`,
      description: "Lines using this category become “Other”. The lines themselves are kept.",
      confirmLabel: "Delete category",
      onConfirm: () => deleteCategory.mutateAsync(id),
    });
  }

  function patch(id: number, fields: { emoji?: string; color?: string }) {
    updateCategory.mutate({ id, patch: fields });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        Categories classify expense lines in invoices. Emoji and colour are optional; lines without a
        category show as “Other”.
      </p>

      <form onSubmit={(event) => void add(event)} className="flex items-center gap-1.5">
        <CategoryEmoji value={emoji} onChange={setEmoji} label="Emoji for new category" />
        <CategoryColor value={color} onChange={setColor} label="Color for new category" />
        <Input
          aria-label="New category name"
          placeholder="e.g. Meetings, Labor charge"
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="min-w-0 flex-1"
        />
        <Button type="submit" size="icon" aria-label="Add category" disabled={!name.trim() || createCategory.isPending}>
          <PlusIcon />
        </Button>
      </form>

      {categories.length === 0 ? (
        <p className="rounded-[9px] border-2 border-dashed border-border px-3 py-5 text-center text-xs text-muted-foreground">
          No categories yet. Everything will be filed under “Other”.
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {categories.map((category) => (
            <div
              key={category.id}
              className={cn(
                "flex items-center gap-1 rounded-[9px] border-2 border-surface-sunken bg-card p-1.5",
                category.archived && "opacity-60",
              )}
            >
              <CategoryEmoji
                value={category.emoji ?? ""}
                onChange={(emoji) => patch(category.id, { emoji })}
                label={`Emoji for ${category.name}`}
              />
              <CategoryColor
                value={category.color ?? ""}
                onChange={(color) => patch(category.id, { color })}
                label={`Color for ${category.name}`}
              />
              <Input
                key={category.id}
                aria-label={`Name of ${category.name}`}
                defaultValue={category.name}
                maxLength={40}
                onBlur={(event) => {
                  const next = event.target.value.trim();
                  if (next && next !== category.name) {
                    updateCategory.mutate({ id: category.id, patch: { name: next } });
                  }
                }}
                className="h-7 min-w-0 flex-1 border-0 bg-transparent text-sm shadow-none"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={category.archived ? `Unarchive ${category.name}` : `Archive ${category.name}`}
                title={category.archived ? "Unarchive" : "Archive"}
                onClick={() =>
                  updateCategory.mutate({
                    id: category.id,
                    patch: { archived: !category.archived },
                  })
                }
              >
                <ArchiveIcon />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete ${category.name}`}
                onClick={() => remove(category.id, category.name)}
              >
                <Trash2Icon className="text-danger" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
