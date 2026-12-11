import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({ className, ...p }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto rounded-xl bg-surface-1 shadow-[inset_0_0_0_1px_var(--line)]">
      <table className={cn("w-full border-separate border-spacing-0 text-left text-[13px]", className)} {...p} />
    </div>
  );
}

export const Th = ({ className, ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) => (
  <th
    className={cn(
      "sticky top-0 z-[1] h-9 px-4 text-xs font-medium text-zinc-500 bg-surface-2 first:rounded-tl-xl last:rounded-tr-xl",
      className
    )}
    {...p}
  />
);

export const Td = ({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
  <td
    className={cn(
      "px-4 py-3 align-middle text-[13px] text-fg border-t border-line group-first/row:border-t-0",
      className
    )}
    {...p}
  />
);

export const Tr = ({ className, ...p }: React.HTMLAttributes<HTMLTableRowElement>) => (
  <tr className={cn("group/row transition-colors hover:bg-surface-2/70", className)} {...p} />
);
