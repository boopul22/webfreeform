import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";

/** Carbon surface with an inset hairline (no drop shadow), 12px radius. */
export const Card = ({ className, ...p }: ComponentProps<"div">) => (
  <div data-slot="card" className={cn("rounded-card bg-white/[0.02] shadow-card", className)} {...p} />
);
export const CardHeader = ({ className, ...p }: ComponentProps<"div">) => (
  <div data-slot="card-header" className={cn("flex flex-col gap-1 p-5 pb-0 sm:p-6 sm:pb-0", className)} {...p} />
);
export const CardTitle = ({ className, ...p }: ComponentProps<"h2">) => (
  <h2 data-slot="card-title" className={cn("text-[15px]/5 font-[590] tracking-[-0.011em] text-paper", className)} {...p} />
);
export const CardDescription = ({ className, ...p }: ComponentProps<"p">) => (
  <p data-slot="card-description" className={cn("text-sm/5 text-fog", className)} {...p} />
);
export const CardContent = ({ className, ...p }: ComponentProps<"div">) => (
  <div data-slot="card-content" className={cn("p-5 sm:p-6", className)} {...p} />
);
export const CardFooter = ({ className, ...p }: ComponentProps<"div">) => (
  <div data-slot="card-footer" className={cn("flex items-center gap-3 border-t border-white/[0.06] px-5 py-3 sm:px-6", className)} {...p} />
);

/**
 * Compact list of features that aren't built yet (fix brief decision 5): a name, an optional trailing tag
 * (e.g. `<ProTag/>`) and one line each. No fake controls. Put it inside a SectionCard titled with `<ComingSoon/>`.
 */
export function SoonList({ items, label }: { items: { name: string; text: ReactNode; tag?: ReactNode }[]; label: string }) {
  return (
    <ul className="border-t border-white/[0.06]" aria-label={label}>
      {items.map((f) => (
        <li key={f.name} className="grid gap-x-4 gap-y-0.5 border-b border-white/[0.06] py-2.5 sm:grid-cols-[200px_1fr]">
          <span className="flex items-baseline gap-2 text-sm/5 font-[510] text-mist">
            {f.name}
            {f.tag}
          </span>
          <span className="text-[13px]/5 text-fog">{f.text}</span>
        </li>
      ))}
    </ul>
  );
}
