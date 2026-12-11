import * as React from "react";

/** Expands by animating grid rows 0fr to 1fr, so the height follows the content with no measuring. */
export function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1.2,0.36,1)] ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
      <div className="min-h-0 overflow-hidden" inert={!open} aria-hidden={!open}>
        {children}
      </div>
    </div>
  );
}
