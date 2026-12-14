import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";

/**
 * Status pills in the brand palette (owner, 2026-12-12: lime + greys, no industry green/teal/violet):
 *   success = lime (active, verified, within limit)    info = bright grey (counts)    neutral = grey (none / zero)
 *   iris    = "Pro": lime outline                      lavender = "Coming soon": grey
 *   warning = amber, danger = red: kept ONLY for real warnings (paused, pending, nearing/over limit, spam, bounced).
 * Soft tint background + hairline border in the same hue + bright text; a leading dot on status pills.
 */
const badgeVariants = cva(
  "inline-flex h-[22px] items-center gap-1.5 rounded-full border px-2 text-xs font-[510] whitespace-nowrap tabular-nums [&_svg]:size-3",
  {
    variants: {
      variant: {
        success: "border-soft-lime/20 bg-soft-lime/[0.07] text-soft-lime",
        warning: "border-soft-amber/20 bg-soft-amber/[0.07] text-soft-amber",
        danger: "border-soft-red/20 bg-soft-red/[0.07] text-soft-red",
        info: "border-white/15 bg-white/[0.06] text-bone",
        iris: "border-soft-lime/30 bg-transparent text-soft-lime",
        lavender: "border-white/10 bg-white/[0.04] text-fog",
        brand: "border-soft-lime/20 bg-soft-lime/[0.07] text-soft-lime",
        accent: "border-soft-lime/20 bg-soft-lime/[0.07] text-soft-lime",
        neutral: "border-white/10 bg-white/[0.04] text-fog",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

const DOT: Record<string, string> = {
  success: "bg-soft-lime-dim",
  warning: "bg-soft-amber",
  danger: "bg-soft-red",
  info: "bg-bone",
  iris: "bg-soft-lime-dim",
  lavender: "bg-fog",
  brand: "bg-soft-lime-dim",
  accent: "bg-soft-lime-dim",
  neutral: "bg-fog",
};

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

export const Badge = ({
  className,
  variant,
  dot = false,
  children,
  ...p
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { dot?: boolean }) => (
  <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...p}>
    {dot && <span className={cn("size-1.5 shrink-0 rounded-full", DOT[variant ?? "neutral"])} aria-hidden="true" />}
    {children}
  </span>
);

/** Quiet status for normal / healthy states: small dot + muted text, no pill (pills are for states that need attention). */
export const StatusText = ({ children, tone = "ok", className }: { children: ReactNode; tone?: "ok" | "off"; className?: string }) => (
  <span className={cn("inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap text-fog", className)}>
    <span className={cn("size-1.5 shrink-0 rounded-full", tone === "ok" ? "bg-soft-lime-dim" : "bg-ash")} aria-hidden="true" />
    {children}
  </span>
);

/**
 * One vocabulary for a linked email's state everywhere (copy dictionary): Verified is quiet text; Pending (amber),
 * Bounced (red) and Unsubscribed (neutral) are pills because the owner should act.
 */
export function EmailStatus({ status, className }: { status: string; className?: string }) {
  if (status === "verified") return <StatusText className={className}>Verified</StatusText>;
  if (status === "pending")
    return (
      <Badge variant="warning" dot className={className}>
        Pending
      </Badge>
    );
  if (status === "bounced")
    return (
      <Badge variant="danger" dot className={className}>
        Bounced
      </Badge>
    );
  return (
    <Badge variant="neutral" dot className={className}>
      Unsubscribed
    </Badge>
  );
}

/**
 * A button label that swaps (Save → Saving…) without changing the button's width: every label sits in one
 * grid cell and the inactive one is `invisible` (shift audit P1-8). `active` picks which label shows.
 */
export function SwapLabel({ labels, active }: { labels: ReactNode[]; active: number }) {
  return (
    <span className="inline-grid">
      {labels.map((l, i) => (
        <span key={i} className={cn("col-start-1 row-start-1 inline-flex items-center justify-center gap-[inherit]", i !== active && "invisible")} aria-hidden={i !== active || undefined}>
          {l}
        </span>
      ))}
    </span>
  );
}
