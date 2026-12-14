import type { ComponentProps, ReactNode, Ref } from "react";
import { cn } from "../../lib/utils";

/**
 * Edge-to-edge lists inside the content panel (no box-in-box): rows run to the panel edges, hairline dividers,
 * and their padding lines up with the panel header title.
 */
export const EDGE = "bleed";
export const EDGE_PAD = "px-gutter";

/** Group header above a list (13px, mist, 590): readable section labels. */
export function GroupHeader({ children, action, className, id }: { children: ReactNode; action?: ReactNode; className?: string; id?: string }) {
  return (
    <div className={cn(EDGE, EDGE_PAD, "flex min-h-8 items-center gap-2 pb-1.5", className)}>
      <h2 id={id} className="text-[13px] font-[590] text-mist">
        {children}
      </h2>
      {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
    </div>
  );
}

export function EdgeList({ children, className, label, listRef }: { children: ReactNode; className?: string; label?: string; listRef?: Ref<HTMLUListElement> }) {
  return (
    <ul ref={listRef} aria-label={label} className={cn(EDGE, "border-t border-white/[0.06]", className)}>
      {children}
    </ul>
  );
}

/**
 * A list row (min 48px). Two lead types only (grid audit §1.3), so text columns line up across the app:
 * - a bare 16px icon (`<RowIcon>`): text starts 28px in;
 * - a 32px tile (`<RowTile>`): text starts 44px in.
 * Put a stretched link inside (`ROW_LINK`) to make the whole row clickable. `twoLine` aligns every cell to the
 * first text line instead of centring against the block.
 */
export function EdgeRow({ children, className, twoLine, ...rest }: { children: ReactNode; className?: string; twoLine?: boolean } & Omit<ComponentProps<"li">, "children" | "className">) {
  return (
    <li
      {...rest}
      className={cn(
        "group/row relative flex min-h-12 gap-3 border-b border-white/[0.06] py-3.5 transition-colors duration-150 hover:bg-white/[0.03] active:bg-white/[0.05]",
        twoLine ? "items-start" : "items-center",
        EDGE_PAD,
        className,
      )}
    >
      {children}
    </li>
  );
}

/** Bare 16px leading icon, centred on the first text line. */
export function RowIcon({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("icon-line w-4 justify-center text-fog [&_svg]:size-4", className)} aria-hidden="true">{children}</span>;
}

/** 32px leading tile (soft lime by default; `muted` for unavailable / coming-soon items). */
export function RowTile({ children, muted, className }: { children: ReactNode; muted?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-[8px] [&_svg]:size-4",
        muted ? "bg-white/[0.04] text-fog" : "bg-soft-lime/[0.08] text-soft-lime",
        className,
      )}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

/**
 * Stat tile with three FIXED rows (label 28 / value 32 / footer 20, 12px apart) so numbers and footers share
 * baselines across a strip (grid audit §1.4). One left edge; the icon tile sits in the top-right corner.
 * Always pass a footer (helper text or a bar) so every tile has the same anatomy.
 */
export function StatTile({
  label,
  icon,
  value,
  suffix,
  footer,
  className,
}: {
  label: string;
  icon?: ReactNode;
  value: ReactNode;
  suffix?: ReactNode;
  footer: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid min-w-0 grid-rows-[28px_32px_20px] gap-y-3 px-gutter py-5", className)}>
      <dt className="flex min-w-0 items-center justify-between gap-3">
        <span className="truncate text-[13px]/5 font-[510] text-fog">{label}</span>
        {icon && (
          <span className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-soft-lime/[0.08] text-soft-lime [&_svg]:size-4" aria-hidden="true">
            {icon}
          </span>
        )}
      </dt>
      <dd className="flex min-w-0 items-baseline gap-1.5">
        <span className="text-[28px]/8 font-[590] tracking-[-0.02em] text-paper tabular-nums">{value}</span>
        {suffix && <span className="truncate text-[13px]/5 text-fog tabular-nums">{suffix}</span>}
      </dd>
      <dd className="flex h-5 min-w-0 items-center gap-3 text-[13px]/5 text-fog">{footer}</dd>
    </div>
  );
}

/** Stretches a link over its row; interactive children need `relative z-10`. */
export const ROW_LINK =
  "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-soft-lime";
