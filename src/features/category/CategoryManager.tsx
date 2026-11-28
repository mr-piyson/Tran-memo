import { useState, type FormEvent } from "react";
import { ArchiveIcon, PlusIcon, Trash2Icon } from "lucide-react";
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

const DEFAULT_COLOR = "#8b5cf6";

export function CategoryManager() {
  const [name, setName] = useState("");
  const [color, setColor] = useState(DEFAULT_COLOR);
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
      await createCategory.mutateAsync({ name: trimmed, color });
      setName("");
      setColor(DEFAULT_COLOR);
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

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        Categories classify expense lines in invoices. Lines without a category show as “Other”.
      </p>

      <form onSubmit={(event) => void add(event)} className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Category color"
          value={color}
          onChange={(event) => setColor(event.target.value)}
          className="size-9 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
        />
        <Input
          aria-label="New category name"
          placeholder="e.g. Meetings, Labor charge"
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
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
                "flex items-center gap-2 rounded-[9px] border-2 border-surface-sunken bg-card p-1.5",
                category.archived && "opacity-60",
              )}
            >
              <input
                type="color"
                aria-label={`Color for ${category.name}`}
                value={category.color}
                onChange={(event) =>
                  updateCategory.mutate({
                    id: category.id,
                    patch: { color: event.target.value },
                  })
                }
                className="size-7 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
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
