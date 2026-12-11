import * as React from "react";
import { motion } from "motion/react";
import { spring } from "@/lib/motion";

/** A segmented control whose indicator slides to the active item. `id` keeps two controls on one page apart. */
export function Segmented<T extends string>({
  id,
  value,
  options,
  onChange,
  label,
}: {
  id: string;
  value: T;
  options: { value: T; label: React.ReactNode; count?: number }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-[9px] bg-surface-2 p-0.5 text-[13px] font-medium shadow-[inset_0_0_0_1px_var(--line)]">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`relative cursor-pointer select-none rounded-[7px] px-3 py-1.5 transition-colors ${active ? "text-fg" : "text-zinc-400 hover:text-fg"}`}
          >
            {active && (
              <motion.span layoutId={`seg-${id}`} transition={spring.indicator} className="absolute inset-0 rounded-[7px] bg-surface-3 shadow-[inset_0_0_0_1px_var(--line-strong)]" />
            )}
            <span className="relative flex items-center gap-1.5">
              {o.label}
              {o.count !== undefined && <span className="font-mono text-xs text-zinc-500">{o.count}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
