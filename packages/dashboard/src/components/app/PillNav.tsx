import { Code2, Inbox, Plug, Settings, type LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router";
import { cn } from "../../lib/utils";

/**
 * Row of pill tabs that are real links (form sections, account sections). Active pill is filled.
 * The row scrolls sideways on small screens: it bleeds into the gutter (first pill still on the content edge),
 * keeps the active pill in view, and pads 2px so the focus ring is never clipped by the scroller.
 */
export function PillNav({ label, items, className }: { label: string; items: { to: string; label: string }[]; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    // Scroll only the row (scrollIntoView would also scroll the page).
    const a = active.getBoundingClientRect();
    const left = nav.scrollLeft + a.left - nav.getBoundingClientRect().left - (nav.clientWidth - a.width) / 2;
    nav.scrollTo({ left: Math.max(0, left) });
  }, [pathname]);
  return (
    <nav
      ref={ref}
      aria-label={label}
      className={cn("mx-[calc(var(--gutter)*-1)] mb-8 snap-x scroll-px-(--gutter) overflow-x-auto px-(--gutter) py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}
    >
      <ul className="flex w-max gap-1.5">
        {items.map((t) => (
          <li key={t.to} className="snap-start">
            <NavLink
              to={t.to}
              className={({ isActive }) =>
                cn(
                  "inline-flex h-7 items-center rounded-full border px-3 text-[12.5px] font-[510] whitespace-nowrap transition-colors duration-150 pointer-coarse:h-10 pointer-coarse:px-3.5",
                  "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-soft-lime",
                  isActive ? "border-transparent bg-white/[0.08] text-paper" : "border-graphite text-fog hover:border-smoke hover:text-paper active:bg-white/[0.05]",
                )
              }
            >
              {t.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A form's four sections, shared by the sidebar tree and the form page's tab bar. */
export const FORM_SECTIONS = [
  { to: "setup", label: "Setup", icon: Code2 },
  { to: "settings", label: "Settings", icon: Settings },
  { to: "submissions", label: "Submissions", icon: Inbox },
  { to: "integrations", label: "Integrations", icon: Plug },
] as const;

/**
 * Underline tabs (icon + label) that are real links. The active tab gets aria-current and a 2px bar on the
 * hairline below. Scrolls sideways on narrow screens, keeping the active tab in view.
 */
export function TabNav({ label, items, className }: { label: string; items: { to: string; label: string; icon?: LucideIcon }[]; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    const a = active.getBoundingClientRect();
    const left = nav.scrollLeft + a.left - nav.getBoundingClientRect().left - (nav.clientWidth - a.width) / 2;
    nav.scrollTo({ left: Math.max(0, left) });
  }, [pathname]);
  return (
    <nav ref={ref} aria-label={label} className={cn("overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      <ul className="flex w-max gap-5 sm:gap-6">
        {items.map(({ to, label: text, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                cn(
                  "relative inline-flex h-10 items-center gap-1.5 rounded-[4px] text-[13.5px] font-[510] whitespace-nowrap transition-colors duration-150 pointer-coarse:h-11",
                  "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors after:duration-150",
                  "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-soft-lime",
                  isActive ? "text-paper after:bg-paper" : "text-fog after:bg-transparent hover:text-mist",
                )
              }
            >
              {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
              {text}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
