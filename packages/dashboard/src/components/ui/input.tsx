import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const base =
  "block w-full rounded-[6px] border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-sm text-paper placeholder:text-ash transition-colors " +
  "hover:border-white/[0.14] focus:border-mist focus:outline-none focus-visible:outline-none " +
  "disabled:cursor-not-allowed disabled:opacity-50 read-only:text-mist aria-invalid:border-soft-red/[0.56]";

export const Input = ({ className, ...p }: ComponentProps<"input">) => (
  <input data-slot="input" className={cn(base, "h-9 pointer-coarse:h-11", className)} {...p} />
);
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => (
  <textarea data-slot="textarea" className={cn(base, "min-h-24 leading-5", className)} {...p} />
);
