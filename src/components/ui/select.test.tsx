import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

describe("Select", () => {
  it("shows the selected item's content instead of its value", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <Select defaultValue="second">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="first">First option</SelectItem>
            <SelectItem value="second">Second option</SelectItem>
          </SelectContent>
        </Select>,
      );
    });

    expect(host.querySelector('[data-slot="select-value"]')).toHaveTextContent("Second option");
    expect(host.querySelector('[data-slot="select-value"]')).not.toHaveTextContent("second");
    await act(async () => root.unmount());
    host.remove();
  });
});
