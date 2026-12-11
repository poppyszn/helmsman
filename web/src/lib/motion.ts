import type { Transition } from "motion/react";

/** Springs from the motion spec (docs/design-system.md section 5). */
export const spring = {
  page: { type: "spring", stiffness: 380, damping: 34 } satisfies Transition,
  list: { type: "spring", stiffness: 420, damping: 36 } satisfies Transition,
  layout: { type: "spring", stiffness: 400, damping: 38 } satisfies Transition,
  indicator: { type: "spring", stiffness: 520, damping: 40 } satisfies Transition,
  menu: { type: "spring", stiffness: 600, damping: 36 } satisfies Transition,
  dialog: { type: "spring", stiffness: 420, damping: 34 } satisfies Transition,
};

/** List items enter 35ms apart, capped so a long list never drags. */
export const stagger = (i: number) => ({ delay: Math.min(i, 10) * 0.035 });

export const rise = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
};
