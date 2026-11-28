import type { PanInfo } from "motion/react";
import { describe, expect, it } from "vitest";

import { draggedPastThreshold } from "@/components/ui/motion-dismiss";
import { paneDirection, paneKey } from "@/lib/motion";

describe("paneKey", () => {
  it("maps each route shape to one pane", () => {
    expect(paneKey("/")).toBe("dealers");
    expect(paneKey("/dealers/1")).toBe("notes");
    expect(paneKey("/dealers/1/notes/2")).toBe("thread");
    expect(paneKey("/dealers/1/detail")).toBe("detail");
  });
});

describe("paneDirection", () => {
  it("pushes on the way in and pops on the way back", () => {
    expect(paneDirection(null, "dealers")).toBe(0);
    expect(paneDirection("dealers", "notes")).toBe(1);
    expect(paneDirection("notes", "thread")).toBe(1);
    expect(paneDirection("thread", "notes")).toBe(-1);
    expect(paneDirection("notes", "dealers")).toBe(-1);
  });

  it("fades when swapping panes at the same depth", () => {
    expect(paneDirection("thread", "detail")).toBe(0);
    expect(paneDirection("detail", "thread")).toBe(0);
  });
});

describe("draggedPastThreshold", () => {
  function panInfo(offset: number, velocity: number) {
    return { offset: { x: offset, y: offset }, velocity: { x: velocity, y: velocity } } as PanInfo;
  }

  it("dismisses on a long drag or a fast flick", () => {
    expect(draggedPastThreshold(panInfo(100, 0), "y")).toBe(true);
    expect(draggedPastThreshold(panInfo(40, 600), "y")).toBe(true);
  });

  it("respects the sign for left and top sheets", () => {
    expect(draggedPastThreshold(panInfo(-120, 0), "x", -1)).toBe(true);
    expect(draggedPastThreshold(panInfo(-120, 0), "x", 1)).toBe(false);
  });

  it("ignores small, slow drags", () => {
    expect(draggedPastThreshold(panInfo(20, 100), "y")).toBe(false);
  });
});
