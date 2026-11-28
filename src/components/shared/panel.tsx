import { useEffect, useState, type ReactNode } from "react";
import { ArchiveXIcon } from "lucide-react";

export const headerClass =
  "flex h-[60px] flex-none items-center gap-2.5 bg-card px-3 shadow-header";
export const headerTitleClass = "text-base leading-[1.15]";
export const headerSubClass = "text-xs text-muted-foreground";
export const rowMetaClass = "text-[11px] text-muted-foreground";
export const fabClass =
  "absolute end-4 bottom-[18px] z-[5] grid size-[54px] min-w-[54px] place-items-center rounded-2xl bg-primary text-fab-fg shadow-fab active:scale-[0.96]";

export function EmptyPanel({ text, icon }: { text: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center text-[26px] font-light text-text-faint">
      {icon ?? <ArchiveXIcon strokeWidth={1} className="size-[90px]" />}
      <span>{text}</span>
    </div>
  );
}

/** Keeps typing responsive even with a large list. */
export function useDebounced<T>(value: T, delay = 150): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
