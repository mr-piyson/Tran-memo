import { AnimatePresence, motion, useReducedMotion, type PanInfo, type Variants } from "motion/react";
import type { ReactNode } from "react";

import { MOTION, type PaneDirection } from "@/lib/motion";

/** Mobile-only pane host: animated push/pop plus an edge-to-edge swipe-back. */
export default function PaneTransition({
  paneKey,
  direction,
  canGoBack,
  layoutDirection,
  onBack,
  children,
}: {
  paneKey: string;
  direction: PaneDirection;
  canGoBack: boolean;
  layoutDirection: "ltr" | "rtl";
  onBack: () => void;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  // Push/pop and swipe-back follow the reading direction set in Settings.
  const sign = layoutDirection === "rtl" ? -1 : 1;
  const slide = (percent: number) => (reduceMotion ? 0 : `${percent * sign}%`);

  const variants: Variants = {
    initial: (dir: PaneDirection) => ({
      x: dir > 0 ? slide(24) : dir < 0 ? slide(-16) : 0,
      opacity: reduceMotion ? 1 : 0,
      zIndex: dir >= 0 ? 2 : 1,
    }),
    animate: (dir: PaneDirection) => ({
      x: 0,
      opacity: 1,
      zIndex: dir >= 0 ? 2 : 1,
    }),
    exit: (dir: PaneDirection) => ({
      x: dir > 0 ? slide(-20) : dir < 0 ? slide(100) : 0,
      opacity: reduceMotion ? 0 : 0.6,
      // Push: the new pane covers the old one. Pop: the old pane slides away
      // on top of the pane it reveals.
      zIndex: dir < 0 ? 2 : 1,
      pointerEvents: "none",
    }),
  };

  function handleDragEnd(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    const offset = info.offset.x * sign;
    const velocity = info.velocity.x * sign;
    if (
      offset > MOTION.dismissOffset ||
      (offset > 30 && velocity > MOTION.dismissVelocity)
    ) {
      onBack();
    }
  }

  return (
    <AnimatePresence initial={false} custom={direction} mode="popLayout">
      <motion.div
        key={paneKey}
        className="absolute inset-0 flex min-h-0 min-w-0 bg-background"
        custom={direction}
        variants={variants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={{ duration: reduceMotion ? 0 : MOTION.duration, ease: MOTION.ease }}
        drag={canGoBack && !reduceMotion ? "x" : false}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.12}
        onDragEnd={handleDragEnd}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
