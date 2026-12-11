import * as React from "react";
import { cn } from "@/lib/utils";
import type { Status } from "@/lib/api";

type StatusConfig = { label: string; color: string; text: string };

/** Healthy, degraded and down differ in lightness as well as hue, and the word is always shown. */
const statusMap: Record<Status, StatusConfig> = {
  healthy: { label: "healthy", color: "var(--healthy)", text: "text-fg" },
  degraded: { label: "degraded", color: "var(--degraded)", text: "text-degraded" },
  down: { label: "down", color: "var(--down)", text: "text-down" },
  unknown: { label: "unknown", color: "var(--text-faint)", text: "text-zinc-400" },
};

/** The status dot: a ring pulses once whenever the status changes (not on first paint). */
export function StatusDot({ status, className }: { status: Status; className?: string }) {
  const config = statusMap[status] ?? statusMap.unknown;
  const prev = React.useRef(status);
  const [flash, setFlash] = React.useState(0);
  React.useEffect(() => {
    if (prev.current !== status) {
      prev.current = status;
      setFlash((n) => n + 1);
    }
  }, [status]);
  return (
    <span
      key={flash}
      aria-hidden
      className={cn("inline-block size-2 shrink-0 rounded-full transition-colors duration-200", flash > 0 && "animate-flash", className)}
      style={{ background: config.color, ["--ring-color" as string]: config.color }}
    />
  );
}

export function StatusBadge({
  status,
  showLabel = true,
}: {
  status: Status;
  size?: "default" | "sm";
  showLabel?: boolean;
}) {
  const config = statusMap[status] ?? statusMap.unknown;
  return (
    <span className="inline-flex items-center gap-2 select-none text-[13px] font-medium">
      <StatusDot status={status} />
      {showLabel && <span className={cn("transition-colors duration-200", config.text)}>{config.label}</span>}
    </span>
  );
}

/** A dot that breathes while the thing it marks is live (a stream, a running step). Nothing else loops. */
export function LiveDot({ color = "var(--healthy)", className }: { color?: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2 rounded-full animate-live", className)}
      style={{ background: color, ["--ring-color" as string]: color }}
    />
  );
}
