import type { ReactNode } from "react";

/** Animated expand/collapse (see .wff-collapse in index.css). Closed content stays mounted but is inert and hidden from AT. */
export function Collapse({ open, id, children }: { open: boolean; id?: string; children: ReactNode }) {
  return (
    <div id={id} className="wff-collapse" data-open={open} inert={!open} aria-hidden={!open}>
      <div>{children}</div>
    </div>
  );
}
