import { AnimatePresence, motion, useReducedMotion, type PanInfo, type Variants } from "motion/react";
import type { ReactNode } from "react";

import { MOTION, type PaneDirection } from "@/lib/motion";

/** Mobile-only pane host: animated push/pop plus an edge-to-edge swipe-back. */
export default function PaneTransition({
  paneKey,
  direction,
  canGoBack,
  onBack,
  children,
}: {
  paneKey: string;
  direction: PaneDirection;
  canGoBack: boolean;
  onBack: () => void;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();

  const variants: Variants = {
    initial: (dir: PaneDirection) => ({
      x: reduceMotion ? 0 : dir > 0 ? "24%" : dir < 0 ? "-16%" : 0,
      opacity: reduceMotion ? 1 : 0,
      zIndex: dir >= 0 ? 2 : 1,
    }),
    animate: (dir: PaneDirection) => ({
      x: 0,
      opacity: 1,
      zIndex: dir >= 0 ? 2 : 1,
    }),
    exit: (dir: PaneDirection) => ({
      x: reduceMotion ? 0 : dir > 0 ? "-20%" : dir < 0 ? "100%" : 0,
      opacity: reduceMotion ? 0 : 0.6,
      // Push: the new pane covers the old one. Pop: the old pane slides away
      // on top of the pane it reveals.
      zIndex: dir < 0 ? 2 : 1,
      pointerEvents: "none",
    }),
  };

  function handleDragEnd(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    if (info.offset.x > MOTION.dismissOffset || (info.offset.x > 30 && info.velocity.x > MOTION.dismissVelocity)) {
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
