import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

/**
 * Dashed, rounded frame (Linear-style empty states and drop zones). Drawn with an SVG rect so the dashes are
 * long and even and follow the rounded corners, which CSS `border-style: dashed` cannot do.
 */
export function DashedFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("wff-frame relative rounded-[16px]", className)}>
      <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <rect
          x="0.5"
          y="0.5"
          rx="16"
          ry="16"
          style={{ width: "calc(100% - 1px)", height: "calc(100% - 1px)" }}
          fill="none"
          stroke="rgb(255 255 255 / 0.13)"
          strokeWidth="1"
          strokeDasharray="6 6"
        />
      </svg>
      {children}
    </div>
  );
}

/** Our own empty-state illustration: three small stacked cards that fan out a little on hover (rare screen, so a touch of delight). */
export function CardStack({ cards }: { cards: { icon: ReactNode; title: string; meta: string }[] }) {
  const tilt = ["wff-card-l", "wff-card-c", "wff-card-r"];
  return (
    <div className="wff-stack relative mx-auto mb-8 flex h-[132px] w-[340px] max-w-full items-end justify-center" aria-hidden="true">
      {cards.slice(0, 3).map((c, i) => (
        <div
          key={c.title}
          className={cn(
            "absolute bottom-2 w-[150px] rounded-[10px] border border-white/[0.08] bg-gradient-to-b from-[#17181a] to-carbon p-3 shadow-[0_8px_24px_rgb(0_0_0/0.45)]",
            tilt[i],
          )}
        >
          <div className="mb-2 flex size-6 items-center justify-center rounded-[6px] bg-soft-lime/[0.08] text-soft-lime [&_svg]:size-3.5">{c.icon}</div>
          <p className="truncate text-[12.5px] font-[510] text-bone">{c.title}</p>
          <p className="truncate text-xs text-ash">{c.meta}</p>
          <div className="mt-2.5 space-y-1.5">
            <div className="h-1 w-4/5 rounded-full bg-white/[0.08]" />
            <div className="h-1 w-1/2 rounded-full bg-white/[0.06]" />
          </div>
        </div>
      ))}
    </div>
  );
}
