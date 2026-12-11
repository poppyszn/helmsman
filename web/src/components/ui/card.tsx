import * as React from "react";
import { cn } from "@/lib/utils";

/** A raised surface: tonal lift and a hairline, no boxy border. */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl bg-surface-1 p-5 text-fg shadow-[inset_0_0_0_1px_var(--line)] transition-colors",
        className
      )}
      {...props}
    />
  );
}
