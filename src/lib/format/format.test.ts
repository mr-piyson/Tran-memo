import { describe, expect, it } from "vitest";
import { formatDate, formatListDate, formatMonth, formatTime } from "./date";
import { csvAmount, formatAmount, formatSigned, parseAmount } from "./money";

describe("money", () => {
  it("formats fils as fixed three-decimal BHD", () => {
    expect(formatAmount(1000)).toBe("1.000 BD");
    expect(formatAmount(12345)).toBe("12.345 BD");
    expect(formatAmount(-250)).toBe("-0.250 BD");
  });

  it("formats signed totals", () => {
    expect(formatSigned(500)).toBe("+0.500 BD");
    expect(formatSigned(-500)).toBe("-0.500 BD");
  });

  it("parses decimals into fils and rejects invalid values", () => {
    expect(parseAmount("12.345")).toBe(12345);
    expect(parseAmount("0.001")).toBe(1);
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("-1")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });

  it("exports plain decimal amounts", () => {
    expect(csvAmount(1500)).toBe("1.500");
  });
});

describe("date", () => {
  const iso = "2026-01-28T14:30:00.000Z";

  it("honours every configured format", () => {
    expect(formatDate(iso, "DD/MM/YYYY")).toBe("28/01/2026");
    expect(formatDate(iso, "MM/DD/YYYY")).toBe("01/28/2026");
    expect(formatDate(iso, "YYYY-MM-DD")).toBe("2026-01-28");
    expect(formatDate(iso, "DD MMM YYYY")).toBe("28 Jan 2026");
  });

  it("shows only a time for today's lines", () => {
    expect(formatListDate(new Date().toISOString())).toBe(formatTime(new Date().toISOString()));
    expect(formatListDate(iso)).toBe("28/01/2026");
  });

  it("labels report months", () => {
    expect(formatMonth("2026-01")).toBe("Jan 26");
  });
});
