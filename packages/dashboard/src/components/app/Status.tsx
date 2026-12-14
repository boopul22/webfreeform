import { Link } from "react-router";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

/** Quiet "Coming soon" label (spec F; pills only when necessary). The controls next to it must be disabled. */
export function ComingSoon({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center text-[12.5px] font-[510] whitespace-nowrap text-ash", className)}>Coming soon</span>
  );
}

/** Paid feature tag (spec F). */
export function ProTag({ className, withLink = false }: { className?: string; withLink?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className="text-[12.5px] font-[590] text-soft-lime">Pro</span>
      {withLink && (
        <Link to="/account/billing" className="text-[12.5px] text-fog underline-offset-2 hover:text-paper hover:underline">
          Upgrade
        </Link>
      )}
    </span>
  );
}

/**
 * A settings section: no box. Sections stack in one left-aligned column, separated by dashed lines and space
 * (the content panel is already the card).
 */
export function SectionCard({
  id,
  title,
  badge,
  description,
  children,
  footer,
  className,
  danger,
}: {
  id?: string;
  title: string;
  badge?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  danger?: boolean;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("dash-t scroll-mt-20 py-8", className)}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 id={headingId} className={cn("text-[15px]/5 font-[590] tracking-[-0.012em]", danger ? "text-soft-red" : "text-paper")}>
          {title}
        </h2>
        {badge}
      </div>
      {description && <p className="mt-1 max-w-[65ch] text-sm/5 text-fog">{description}</p>}
      {children && <div className="mt-6 space-y-6">{children}</div>}
      {footer && <div className="mt-6 flex flex-wrap items-center justify-end gap-2">{footer}</div>}
    </section>
  );
}

/**
 * Form-like pages (Setup, Settings, Integrations, Account): ONE 760px column, LEFT-aligned on the content edge,
 * so the left edge never jumps between tabs (grid audit P0-1). `wide` is kept for call-site compatibility.
 */
export function SettingsColumn({ children, className }: { children: ReactNode; wide?: boolean; className?: string }) {
  return <div className={cn("sections content-col", className)}>{children}</div>;
}

/** A label + description + control row (switches). */
export function ToggleRow({
  id,
  label,
  description,
  control,
  note,
  badge,
}: {
  id: string;
  label: ReactNode;
  description?: ReactNode;
  control: ReactNode;
  note?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <label htmlFor={id} className="text-sm/5 font-[510] text-mist">
            {label}
          </label>
          {badge}
        </div>
        {description && (
          <p id={`${id}-desc`} className="mt-0.5 text-[13px]/5 text-fog">
            {description}
          </p>
        )}
        {note && <p className="mt-1 text-[13px]/5 text-soft-amber">{note}</p>}
      </div>
      <div className="icon-line">{control}</div>
    </div>
  );
}
