/** BHD only: amounts are stored as fils (1 BD = 1000 minor units). */

export const DECIMALS = 3;

export function formatAmount(minor: number): string {
  const value = minor / 1000;
  return `${value < 0 ? "-" : ""}${Math.abs(value).toFixed(DECIMALS)} BD`;
}

/** Signed form for totals: +50.000 BD / -12.300 BD. */
export function formatSigned(minor: number): string {
  return `${minor < 0 ? "-" : "+"}${formatAmount(Math.abs(minor))}`;
}

/** Parse a user-entered BD amount into minor units; null when invalid. */
export function parseAmount(input: string): number | null {
  const value = Number(input);
  if (!input.trim() || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 1000);
}

export function csvAmount(minor: number): string {
  return (minor / 1000).toFixed(DECIMALS);
}
