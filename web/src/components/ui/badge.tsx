import * as React from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "default" | "prod" | "ok" | "bad" | "warn" | "cyan" | "indigo";

export function Badge({
  tone = "default",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<BadgeTone, string> = {
    default: "bg-surface-3 text-zinc-300",
    // Production is orange and carries a diamond; red is only ever failure.
    prod: "bg-prod/15 text-prod font-semibold",
    ok: "bg-healthy/15 text-healthy font-medium",
    bad: "bg-down/15 text-down font-medium",
    warn: "bg-degraded/15 text-degraded font-medium",
    cyan: "bg-[var(--info)]/15 text-[var(--info)] font-medium",
    indigo: "bg-accent/15 text-accent font-medium",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[5px] px-2 py-0.5 text-xs font-mono tracking-tight select-none",
        tones[tone],
        className
      )}
    >
      {tone === "prod" && <span aria-hidden className="size-1.5 rotate-45 bg-prod" />}
      {children}
    </span>
  );
}
