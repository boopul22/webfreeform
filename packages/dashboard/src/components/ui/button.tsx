import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

/**
 * Buttons follow DESIGN.md: one lime `default` (primary) per view; everything else is neutral.
 * Touch (pointer: coarse) targets grow to 40-44px; mouse keeps the compact Linear sizes.
 * Control heights: 28 (xs/iconXs/pill) in headers + toolbars, 36 (default/icon) in forms and dialogs.
 */
export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[6px] text-sm font-[510] tracking-[-0.011em] whitespace-nowrap " +
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soft-lime disabled:pointer-events-none disabled:opacity-45 " +
    "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** The ONE bright-lime element per view. Disabled = neutral (an olive block reads as broken). */
        default: "bg-lime text-void shadow-lime hover:bg-lime-hover disabled:bg-white/[0.08] disabled:text-ash disabled:shadow-none disabled:opacity-100",
        secondary: "border border-graphite bg-transparent text-mist hover:border-smoke hover:bg-white/[0.03] hover:text-paper",
        ghost: "text-mist hover:bg-white/5 hover:text-paper",
        destructive: "border border-soft-red/[0.32] bg-soft-red/[0.12] text-soft-red hover:bg-soft-red/[0.20]",
        outlineDanger: "border border-soft-red/[0.24] bg-soft-red/[0.08] text-soft-red hover:bg-soft-red/[0.16]",
        link: "h-auto px-0 text-mist underline-offset-4 hover:text-paper hover:underline",
      },
      size: {
        default: "h-9 px-3.5 max-sm:min-h-11",
        /** 28px: header and toolbar controls (one height per row; grid audit P1-5). */
        xs: "h-7 gap-1.5 px-2.5 text-[13px] pointer-coarse:h-10",
        sm: "h-8 px-3 text-[13px] pointer-coarse:h-10",
        lg: "h-11 px-5 text-sm",
        icon: "size-9 max-sm:size-11",
        iconSm: "size-8 pointer-coarse:size-10",
        /** 28px square icon button for headers/toolbars. */
        iconXs: "size-7 pointer-coarse:size-10",
        /** Small rounded pill (empty states, compact actions). */
        pill: "h-7 rounded-full px-3 text-[13px] pointer-coarse:h-10",
        /** Larger pill for empty-state calls to action (Linear-style). */
        pillLg: "h-9 rounded-full px-4 text-sm pointer-coarse:h-11",
        /** Round 28px icon button. */
        iconRound: "size-7 rounded-full pointer-coarse:size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
