import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Points back toward the previous pane in both LTR and RTL. */
export function BackIcon({ className }: { className?: string }) {
  return <ArrowLeftIcon className={cn("rtl:-scale-x-100", className)} />;
}

/** Points into the next settings panel in both LTR and RTL. */
export function NextIcon({ className }: { className?: string }) {
  return <ChevronRightIcon className={cn("rtl:-scale-x-100", className)} />;
}
