import { Separator as SeparatorPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const Separator = ({ className, orientation = "horizontal", ...p }: ComponentProps<typeof SeparatorPrimitive.Root>) => (
  <SeparatorPrimitive.Root
    data-slot="separator"
    orientation={orientation}
    className={cn("shrink-0 bg-graphite", orientation === "horizontal" ? "h-px w-full" : "h-full w-px", className)}
    {...p}
  />
);
