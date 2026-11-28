import { beforeEach, describe, expect, it } from "vitest";
import { createBrowserStore, STORAGE_KEY } from "./browser-store";
import type { CategoryTotal, InvoiceLine, LedgerStore } from "./types";

let store: LedgerStore;

beforeEach(() => {
  localStorage.clear();
  store = createBrowserStore();
});

function first<T>(rows: T[]): T {
  const row = rows[0];
  if (!row) throw new Error("Expected at least one row");
  return row;
}

async function seedEntity(name = "Ali") {
  const entity = await store.createEntity({ name });
  const invoice = await store.createInvoice({ entityId: entity.id });
  return { entity, invoice };
}

async function addLine(invoiceId: number, amountMinor: number, categoryId: number | null = null) {
  await store.addInvoiceLine({
    invoiceId,
    categoryId,
    description: `line-${amountMinor}`,
    amountMinor,
  });
}

function amounts(lines: InvoiceLine[]) {
  return lines.map((line) => line.amount_minor);
}

function totals(totals: CategoryTotal[]) {
  return totals.map((total) => total.total);
}

describe("entities and invoices", () => {
  it("does not create an empty invoice with a new entity", async () => {
    const entity = await store.createEntity({ name: "Ali" });
    expect(entity.name).toBe("Ali");
    expect(await store.listInvoices(entity.id)).toEqual([]);
  });

  it("creates the first invoice only when asked", async () => {
    const { entity, invoice } = await seedEntity();
    expect(invoice.code).toBe("IN-00001");
    expect(invoice.entity_id).toBe(entity.id);
  });

  it("allocates invoice codes globally, never per entity", async () => {
    const first = await seedEntity("Ali");
    const second = await seedEntity("Sara");
    const extra = await store.createInvoice({ entityId: second.entity.id });
    expect(first.invoice.code).toBe("IN-00001");
    expect(second.invoice.code).toBe("IN-00002");
    expect(extra.code).toBe("IN-00003");
  });

  it("deleting an entity removes its invoices and lines", async () => {
    const { entity, invoice } = await seedEntity();
    await addLine(invoice.id, 1500);
    await store.deleteEntity(entity.id);
    expect(await store.listEntities()).toEqual([]);
    expect(await store.listInvoiceLines(invoice.id)).toEqual([]);
    expect(await store.listInvoiceSummaries()).toEqual([]);
  });
});

describe("invoice lines", () => {
  it("pages newest-first with a cursor and no duplicates", async () => {
    const { invoice } = await seedEntity();
    for (let i = 1; i <= 5; i += 1) {
      await addLine(invoice.id, i * 100);
    }
    const page1 = await store.listInvoiceLinesPage(invoice.id, 2);
    expect(amounts(page1.lines)).toEqual([500, 400]);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await store.listInvoiceLinesPage(invoice.id, 2, page1.nextCursor ?? undefined);
    expect(amounts(page2.lines)).toEqual([300, 200]);
    const page3 = await store.listInvoiceLinesPage(invoice.id, 2, page2.nextCursor ?? undefined);
    expect(amounts(page3.lines)).toEqual([100]);
    expect(page3.nextCursor).toBeNull();
  });

  it("touching an invoice bubbles up to the entity's updated_at", async () => {
    const { entity, invoice } = await seedEntity();
    const before = entity.updated_at;
    await new Promise((resolve) => setTimeout(resolve, 5));
    await addLine(invoice.id, 1000);
    const after = first(await store.listEntities());
    expect(after.updated_at >= before).toBe(true);
  });
});

describe("categories", () => {
  it("uses a virtual Other category when category_id is null", async () => {
    const { invoice } = await seedEntity();
    const category = await store.createCategory({ name: "Meals" });
    await addLine(invoice.id, 1000, null);
    await addLine(invoice.id, 500, category.id);
    expect(await store.listCategoryTotals()).toEqual([
      { categoryId: null, name: "Other", total: 1000, count: 1 },
      { categoryId: category.id, name: "Meals", total: 500, count: 1 },
    ]);
  });

  it("deleting a category keeps lines but moves them to Other", async () => {
    const { invoice } = await seedEntity();
    const category = await store.createCategory({ name: "Meals" });
    await addLine(invoice.id, 1000, category.id);
    await store.deleteCategory(category.id);
    expect(await store.listCategories()).toEqual([]);
    expect(first(await store.listInvoiceLines(invoice.id)).category_id).toBeNull();
    expect(first(await store.listCategoryTotals()).name).toBe("Other");
  });

  it("treats emoji and colour as optional and editable", async () => {
    const plain = await store.createCategory({ name: "Meals" });
    expect(plain.emoji).toBe("");
    expect(plain.color).toBe("");

    const styled = await store.createCategory({
      name: "Travel",
      emoji: "✈️",
      color: "#ff0000",
    });
    expect(styled.emoji).toBe("✈️");
    expect(styled.color).toBe("#ff0000");

    await store.updateCategory(styled.id, { emoji: "🚗", color: "" });
    const updated = first((await store.listCategories()).filter((item) => item.id === styled.id));
    expect(updated.emoji).toBe("🚗");
    expect(updated.color).toBe("");
  });
});

describe("reports", () => {
  it("aggregates expenses across every entity", async () => {
    const a = await seedEntity("Ali");
    const b = await seedEntity("Sara");
    await addLine(a.invoice.id, 1500);
    await addLine(a.invoice.id, 500);
    await addLine(b.invoice.id, 2000);

    const entityTotals = await store.listEntityTotals();
    expect(entityTotals.find((row) => row.name === "Ali")).toMatchObject({ total: 2000, count: 2 });
    expect(entityTotals.find((row) => row.name === "Sara")).toMatchObject({ total: 2000, count: 1 });

    const report = await store.listEntityReport(a.entity.id);
    expect(report).toMatchObject({ total: 2000, count: 2, invoiceCount: 1 });

    const summaries = await store.listInvoiceSummaries();
    expect(summaries.reduce((sum, row) => sum + row.expense, 0)).toBe(4000);
  });

  it("filters category totals by date window", async () => {
    const { invoice } = await seedEntity();
    await addLine(invoice.id, 1000);
    expect(await store.listCategoryTotals({ from: "2999-01-01" })).toEqual([]);
    expect(totals(await store.listCategoryTotals({ to: "2999-01-01" }))).toEqual([1000]);
  });

  it("exports entity lines with invoice codes", async () => {
    const { entity, invoice } = await seedEntity();
    await addLine(invoice.id, 1234);
    const rows = await store.listEntityLines(entity.id);
    expect(rows).toHaveLength(1);
    expect(first(rows)).toMatchObject({ code: "IN-00001", category: "Other", amountMinor: 1234 });
  });
});

describe("settings", () => {
  it("starts with defaults and persists changes in the fresh key", async () => {
    expect(await store.getSettings()).toEqual({ dateFormat: "DD/MM/YYYY", direction: "ltr" });
    await store.updateSettings({ dateFormat: "YYYY-MM-DD", direction: "rtl" });
    expect(await store.getSettings()).toEqual({ dateFormat: "YYYY-MM-DD", direction: "rtl" });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")).toMatchObject({
      settings: { dateFormat: "YYYY-MM-DD", direction: "rtl" },
    });
  });

  it("ignores legacy localStorage keys from the old app", async () => {
    localStorage.setItem("ledger-notes:v4", JSON.stringify({ dealers: [{ name: "Old" }] }));
    expect(await store.listEntities()).toEqual([]);
  });
});
