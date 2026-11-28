import type { DateFormat } from "@/lib/db/types";

export const DATE_FORMATS: readonly DateFormat[] = [
  "DD/MM/YYYY",
  "MM/DD/YYYY",
  "YYYY-MM-DD",
  "DD MMM YYYY",
];

const pad = (value: number) => String(value).padStart(2, "0");

export function formatDate(iso: string, format: DateFormat = "DD/MM/YYYY"): string {
  // A bare YYYY-MM-DD is parsed as UTC midnight; anchor it at local midday so
  // the displayed day does not slip backwards in negative offsets.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(date.getTime())) return "—";
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = String(date.getFullYear());
  const shortMonth = new Intl.DateTimeFormat("en", { month: "short" }).format(date);
  switch (format) {
    case "MM/DD/YYYY":
      return `${month}/${day}/${year}`;
    case "YYYY-MM-DD":
      return `${year}-${month}-${day}`;
    case "DD MMM YYYY":
      return `${day} ${shortMonth} ${year}`;
    default:
      return `${day}/${month}/${year}`;
  }
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(
    new Date(iso),
  );
}

/** Today's entries show a time; older ones follow the configured date format. */
export function formatListDate(iso: string, format: DateFormat = "DD/MM/YYYY"): string {
  const date = new Date(iso);
  if (date.toDateString() === new Date().toDateString()) return formatTime(iso);
  return formatDate(iso, format);
}

export function formatMonth(month: string): string {
  const [year, number] = month.split("-");
  if (!year || !number) return month;
  return new Intl.DateTimeFormat("en", { month: "short", year: "2-digit" }).format(
    new Date(Number(year), Number(number) - 1, 1),
  );
}
