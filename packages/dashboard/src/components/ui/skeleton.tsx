import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const Skeleton = ({ className, ...p }: ComponentProps<"div">) => (
  <div data-slot="skeleton" aria-hidden="true" className={cn("wff-skeleton rounded-[6px] bg-white/[0.05]", className)} {...p} />
);
