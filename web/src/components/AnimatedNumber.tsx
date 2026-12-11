import * as React from "react";
import { animate, useReducedMotion } from "motion/react";

/** A number that counts from its old value to its new one (400ms ease-out). Tabular figures keep the width still. */
export function AnimatedNumber({ value, className }: { value: number; className?: string }) {
  const reduce = useReducedMotion();
  const ref = React.useRef<HTMLSpanElement>(null);
  const from = React.useRef(reduce ? value : 0);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = String(value);
      from.current = value;
      return;
    }
    const c = animate(from.current, value, {
      duration: 0.4,
      ease: "easeOut",
      onUpdate: (v) => {
        from.current = v;
        el.textContent = String(Math.round(v));
      },
    });
    return () => c.stop();
  }, [value, reduce]);
  return (
    <span ref={ref} className={`tnum ${className ?? ""}`}>
      {value}
    </span>
  );
}
