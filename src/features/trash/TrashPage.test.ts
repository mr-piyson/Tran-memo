import { describe, expect, it } from "vitest";
import { buildTrashGroups } from "@/features/trash/TrashPage";
import type { SyncEntityType, TrashedRow } from "@/lib/db/store";

function makeRow(
  entityType: SyncEntityType,
  publicId: string,
  payload: Record<string, unknown>,
  deletedGroupId: string | null,
  deletedAt: string,
): TrashedRow {
  return { entityType, publicId, payload, deletedGroupId, deletedAt };
}

const rows: TrashedRow[] = [
  makeRow("invoice_lines", "l1", { description: "Coffee" }, "g1", "2026-01-01T10:00:00Z"),
  makeRow("invoices", "i1", { code: "IN-00001", label: "July" }, "g1", "2026-01-01T10:00:00Z"),
  makeRow("entities", "e1", { name: "Acme" }, "g1", "2026-01-01T10:00:00Z"),
  makeRow("categories", "c1", { name: "Travel" }, null, "2026-02-01T10:00:00Z"),
];

describe("buildTrashGroups", () => {
  it("groups related tombstones and shows the parent first", () => {
    const groups = buildTrashGroups(rows, "all", "");
    expect(groups.map((group) => group.title)).toEqual(["Travel", "Acme"]);
    const entityGroup = groups.find((group) => group.title === "Acme");
    expect(entityGroup).toBeDefined();
    expect(entityGroup?.rows.map((row) => row.entityType)).toEqual([
      "entities",
      "invoices",
      "invoice_lines",
    ]);
    expect(entityGroup?.totalCount).toBe(3);
  });

  it("filters rows without shrinking the restore group", () => {
    const groups = buildTrashGroups(rows, "invoice_lines", "coffee");
    expect(groups).toHaveLength(1);
    const lineGroup = groups.find((group) => group.title === "Coffee");
    expect(lineGroup).toBeDefined();
    expect(lineGroup?.rows).toHaveLength(1);
    expect(lineGroup?.totalCount).toBe(3);
  });
});
