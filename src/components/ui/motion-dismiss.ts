import type { PanInfo } from "motion/react";
import { createContext, useContext } from "react";

import { MOTION } from "@/lib/motion";

/** Root wrappers provide this so a dragged popup can close its own dialog. */
export const DismissContext = createContext<() => void>(() => {});

export function useDismiss() {
  return useContext(DismissContext);
}

/** sign accounts for sheets that dismiss toward the left or the top. */
export function draggedPastThreshold(info: PanInfo, axis: "x" | "y", sign = 1) {
  const offset = info.offset[axis] * sign;
  const velocity = info.velocity[axis] * sign;
  return offset > MOTION.dismissOffset || (offset > 30 && velocity > MOTION.dismissVelocity);
}
