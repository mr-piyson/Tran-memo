import { describe, expect, it } from "vitest";

import { paneDirection, paneKey } from "@/lib/motion";

describe("paneKey", () => {
  it("maps each route shape to one pane", () => {
    expect(paneKey("/")).toBe("entities");
    expect(paneKey("/entities/1")).toBe("invoices");
    expect(paneKey("/entities/1/invoices/2")).toBe("invoice");
    expect(paneKey("/entities/1/detail")).toBe("detail");
    expect(paneKey("/entities/new")).toBe("entityForm");
    expect(paneKey("/entities/1/edit")).toBe("entityForm");
    expect(paneKey("/reports")).toBe("reports");
    expect(paneKey("/trash")).toBe("trash");
    expect(paneKey("/setup/admin")).toBe("setupAdmin");
    expect(paneKey("/admin/accounts")).toBe("accounts");
    expect(paneKey("/admin/accounts/new")).toBe("accountForm");
    expect(paneKey("/admin/accounts/7/edit")).toBe("accountForm");
    expect(paneKey("/settings")).toBe("settings");
    expect(paneKey("/settings/general")).toBe("settingsSection");
  });
});

describe("paneDirection", () => {
  it("pushes on the way in and pops on the way back", () => {
    expect(paneDirection(null, "entities")).toBe(0);
    expect(paneDirection("entities", "invoices")).toBe(1);
    expect(paneDirection("invoices", "invoice")).toBe(1);
    expect(paneDirection("invoice", "invoices")).toBe(-1);
    expect(paneDirection("invoices", "entities")).toBe(-1);
  });

  it("fades when swapping panes at the same depth", () => {
    expect(paneDirection("invoice", "detail")).toBe(0);
    expect(paneDirection("detail", "invoice")).toBe(0);
    expect(paneDirection("reports", "settings")).toBe(0);
    expect(paneDirection("settings", "settingsSection")).toBe(1);
    expect(paneDirection("settingsSection", "settings")).toBe(-1);
  });
});
