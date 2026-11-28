import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BackIcon, NextIcon } from "./DirectionalIcons";

describe("directional icons", () => {
  it("mirror when the document switches to RTL", () => {
    expect(renderToStaticMarkup(<BackIcon />)).toContain("rtl:-scale-x-100");
    expect(renderToStaticMarkup(<NextIcon />)).toContain("rtl:-scale-x-100");
  });
});
