import { Label as LabelPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";

export const Label = ({ className, ...p }: ComponentProps<typeof LabelPrimitive.Root>) => (
  <LabelPrimitive.Root data-slot="label" className={cn("mb-1.5 block text-sm font-[510] text-mist", className)} {...p} />
);

/** Label + control + hint + error, wired with ids for screen readers. */
export function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
  aside,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
  /** Rendered at the end of the label row (e.g. a Pro tag). */
  aside?: ReactNode;
}) {
  return (
    <div className={className}>
      {/* Fixed 20px label row, so a trailing tag (aside) never pushes the control down (grid audit P2). */}
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
        <Label htmlFor={id} className="mb-0 leading-5">
          {label}
        </Label>
        {aside && <div className="flex shrink-0 items-center">{aside}</div>}
      </div>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-2 text-[12.5px] leading-4 text-fog">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-[12.5px] leading-4 font-[510] text-soft-red">
          {error}
        </p>
      )}
    </div>
  );
}
