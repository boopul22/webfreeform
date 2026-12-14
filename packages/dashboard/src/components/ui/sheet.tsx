import { Dialog as SheetPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { useRef, type ComponentProps, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "../../lib/utils";

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;
export const SheetTitle = ({ className, ...p }: ComponentProps<typeof SheetPrimitive.Title>) => (
  <SheetPrimitive.Title className={cn("text-[17px] font-[590] tracking-[-0.012em] text-paper", className)} {...p} />
);
export const SheetDescription = ({ className, ...p }: ComponentProps<typeof SheetPrimitive.Description>) => (
  <SheetPrimitive.Description className={cn("text-sm text-fog", className)} {...p} />
);

/**
 * Swipe-to-dismiss on touch (gestures skill): the panel follows the finger 1:1 in the closing direction only,
 * and closes past 30% of its width or on a flick (> 0.45 px/ms); otherwise it springs back. Vertical drags
 * stay scrolls. No dependency: pointer events + a transform on the content element.
 */
function useSwipeDismiss(side: "left" | "right", closeRef: React.RefObject<HTMLButtonElement | null>) {
  const st = useRef<{ x: number; y: number; t: number; dx: number; axis: "x" | "y" | null; id: number } | null>(null);
  const sign = side === "left" ? -1 : 1;
  const reset = (el: HTMLElement, animate: boolean) => {
    el.style.transition = animate ? "translate 260ms var(--ease-drawer)" : "";
    el.style.translate = "";
  };
  return {
    onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
      if (e.pointerType === "mouse") return;
      st.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, axis: null, id: e.pointerId };
    },
    onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
      const g = st.current;
      if (!g || g.id !== e.pointerId) return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.axis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        g.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (g.axis === "x") e.currentTarget.setPointerCapture(e.pointerId);
      }
      if (g.axis !== "x") return;
      // Only toward the edge it came from; a little resistance the other way.
      const d = dx * sign > 0 ? dx : dx * 0.15;
      g.dx = d;
      e.currentTarget.style.transition = "none";
      e.currentTarget.style.translate = `${d}px 0`;
    },
    onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
      const g = st.current;
      st.current = null;
      if (!g || g.axis !== "x") return;
      const el = e.currentTarget;
      const v = Math.abs(g.dx) / Math.max(1, e.timeStamp - g.t);
      const far = (g.dx * sign) / el.offsetWidth > 0.3;
      const flick = g.dx * sign > 24 && v > 0.45;
      if (far || flick) {
        el.style.transition = "translate 180ms var(--ease-out)";
        el.style.translate = `${sign * el.offsetWidth}px 0`;
        window.setTimeout(() => {
          closeRef.current?.click();
          // Radix's exit animation would replay from 0; hide it, the panel is already gone.
          el.style.visibility = "hidden";
        }, 170);
      } else reset(el, true);
    },
    onPointerCancel(e: ReactPointerEvent<HTMLDivElement>) {
      st.current = null;
      reset(e.currentTarget, true);
    },
  };
}

/** Slide-in panel (mobile navigation, submission detail, changelog). */
export function SheetContent({
  className,
  children,
  side = "left",
  hideClose = false,
  ...p
}: ComponentProps<typeof SheetPrimitive.Content> & { side?: "left" | "right"; hideClose?: boolean }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipe = useSwipeDismiss(side, closeRef);
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="wff-overlay fixed inset-0 z-50 bg-black/60" />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          "fixed inset-y-0 z-50 flex w-[88%] max-w-sm touch-pan-y flex-col overflow-y-auto bg-carbon focus:outline-none",
          "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
          side === "left" ? "wff-sheet-left left-0 border-r border-graphite" : "wff-sheet-right right-0 border-l border-graphite",
          className,
        )}
        {...swipe}
        {...p}
      >
        {children}
        <SheetPrimitive.Close
          ref={closeRef}
          className={cn(
            "absolute top-[calc(0.75rem+env(safe-area-inset-top))] right-3 flex size-9 items-center justify-center rounded-[6px] text-fog hover:bg-white/5 hover:text-paper focus-visible:outline-2 focus-visible:outline-soft-lime pointer-coarse:size-11",
            hideClose && "sr-only",
          )}
        >
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Close</span>
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}
