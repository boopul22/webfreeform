import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

/** Native checkbox (keeps native keyboard, form and indeterminate behaviour) drawn for the dark UI; see .wff-checkbox in index.css. */
export const Checkbox = ({ className, ...p }: Omit<ComponentProps<"input">, "type">) => (
  <input type="checkbox" className={cn("wff-checkbox", className)} {...p} />
);
