import { describe, expect, it } from "vitest";
import type { Category, DateFormat, Entity, Invoice, InvoiceLine } from "@/lib/db/store";
import { invoicePdfBytes } from "./invoice-pdf";
import { invoiceShareText, type InvoiceShareData } from "./invoice-share";

const dateFormat: DateFormat = "YYYY-MM-DD";

const entity: Entity = {
  id: 1,
  name: "Ali",
  kind: null,
  phone: "",
  email: "",
  emoji: "",
  note: "",
  created_at: "2026-11-01T10:00:00.000Z",
  updated_at: "2026-11-01T10:00:00.000Z",
};

const invoice: Invoice = {
  id: 7,
  entity_id: 1,
  code: "IN-00007",
  label: "November",
  issue_date: "2026-11-28",
  created_at: "2026-11-28",
  updated_at: "2026-11-28",
};

const categories: Category[] = [
  {
    id: 2,
    name: "Groceries",
    color: "",
    emoji: "🛒",
    sort_order: 0,
    archived: false,
    created_at: "2026-11-01T10:00:00.000Z",
    updated_at: "2026-11-01T10:00:00.000Z",
  },
];

const lines: InvoiceLine[] = [
  {
    id: 1,
    invoice_id: 7,
    category_id: 2,
    description: "Tea, biscuits",
    amount_minor: 1500,
    created_at: "2026-11-28",
  },
  {
    id: 2,
    invoice_id: 7,
    category_id: null,
    description: 'A "quote"',
    amount_minor: 250,
    created_at: "2026-11-28",
  },
];

function data(format: InvoiceShareData["format"]): InvoiceShareData {
  return { entity, invoice, lines, categories, dateFormat, format };
}

describe("invoiceShareText", () => {
  it("writes a readable receipt grouped by category", () => {
    const text = invoiceShareText(data("text"));
    expect(text).toContain("November — Ali");
    expect(text).toContain("IN-00007");
    expect(text).toContain("Total 1.750 BD");
    expect(text.indexOf("🛒 Groceries")).toBeLessThan(text.indexOf("Other"));
    expect(text).toContain("Tea, biscuits — 1.500 BD");
  });

  it("escapes CSV cells and keeps amounts in BHD", () => {
    const csv = invoiceShareText(data("csv"));
    expect(csv.split("\r\n")[0]).toBe(
      "invoice_code,invoice_label,entity,created_at,category,description,amount_bhd",
    );
    expect(csv).toContain('"Tea, biscuits"');
    expect(csv).toContain('"A ""quote"""');
    expect(csv).toContain("1.500");
  });

  it("generates a formatted PDF document", async () => {
    const bytes = await invoicePdfBytes(data("pdf"));
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("%PDF");
    expect(bytes.byteLength).toBeGreaterThan(1000);
  });

  it("emits structured JSON with numeric BHD amounts", () => {
    const parsed: unknown = JSON.parse(invoiceShareText(data("json")));
    expect(parsed).toMatchObject({
      currency: "BHD",
      invoice: { code: "IN-00007", label: "November", entity: "Ali" },
      totalBhd: 1.75,
      lines: [
        { category: "🛒 Groceries", description: "Tea, biscuits", amountBhd: 1.5 },
        { category: "Other", description: 'A "quote"', amountBhd: 0.25 },
      ],
    });
  });
});
