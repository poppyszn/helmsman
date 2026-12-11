import { motion } from "motion/react";
import { spring } from "@/lib/motion";

/** Underlined tabs with one indicator that springs to the active tab. */
export function Tabs<T extends string>({
  id,
  value,
  tabs,
  onChange,
  label,
}: {
  id: string;
  value: T;
  tabs: { id: T; label: string }[];
  onChange: (t: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex items-center gap-1 overflow-x-auto" style={{ boxShadow: "0 1px 0 var(--line)" }}>
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={`relative cursor-pointer select-none whitespace-nowrap px-3 py-2.5 text-[13px] font-medium transition-colors ${active ? "text-fg" : "text-zinc-500 hover:text-fg"}`}
          >
            {t.label}
            {active && <motion.span layoutId={`tab-${id}`} transition={spring.indicator} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
          </button>
        );
      })}
    </div>
  );
}
