import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { cn } from "../../lib/utils";

/**
 * A bordered section card for form-like pages (Setup, Settings): icon + title, one-line description,
 * the fields, then an optional footer (the section's own Save button). `danger` tints the border and title red.
 */
export function SectionPanel({
  id,
  icon,
  title,
  badge,
  description,
  children,
  footer,
  danger,
  className,
}: {
  id?: string;
  icon?: ReactNode;
  title: string;
  badge?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  danger?: boolean;
  className?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn(
        "scroll-mt-20 rounded-card border bg-white/[0.02] max-lg:scroll-mt-32",
        danger ? "border-soft-red/[0.24]" : "border-white/[0.08]",
        className,
      )}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start gap-2.5">
          {icon && (
            <span className={cn("icon-line [&_svg]:size-4", danger ? "text-soft-red" : "text-fog")} aria-hidden="true">
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <h2 id={headingId} className={cn("text-[15px]/5 font-[590] tracking-[-0.011em]", danger ? "text-soft-red" : "text-paper")}>
                {title}
              </h2>
              {badge}
            </div>
            {description && <p className="mt-1 max-w-[65ch] text-sm/5 text-fog">{description}</p>}
          </div>
        </div>
        {children && <div className="mt-6 space-y-6">{children}</div>}
      </div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.06] px-5 py-3 sm:px-6">{footer}</div>}
    </section>
  );
}

export interface SectionLink {
  id: string;
  label: string;
  icon: ReactNode;
  danger?: boolean;
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Distance from the viewport top at which a section counts as "in view" (below the sticky header and chip row). */
const ACTIVE_LINE = 140;

/**
 * Section index for long settings pages: a sticky list on the left from lg up, a sideways-scrolling chip row
 * below lg. Clicking scrolls to the section and writes the URL hash; the section in view is highlighted
 * (aria-current="location"). Opening the page with a hash scrolls to that section once the content settles.
 */
export function SectionIndex({ label, items }: { label: string; items: SectionLink[] }) {
  const { hash, pathname, search } = useLocation();
  const navigate = useNavigate();
  const [active, setActive] = useState(() => items.find((i) => `#${i.id}` === hash)?.id ?? items[0]?.id);
  const chipsRef = useRef<HTMLUListElement>(null);
  // While a click-scroll runs, keep the clicked item highlighted instead of the ones scrolled past.
  const lockUntil = useRef(0);

  // Highlight the last section whose top has passed the active line. Scroll events from <main> (lg) and the
  // document (below lg) both reach a capturing document listener.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return;
      let current = items[0]?.id;
      for (const i of items) {
        const el = document.getElementById(i.id);
        if (el && el.getBoundingClientRect().top <= ACTIVE_LINE) current = i.id;
      }
      // At the very bottom the last short sections can never reach the line: pick the last one.
      const lastId = items.at(-1)?.id;
      const last = lastId ? document.getElementById(lastId) : null;
      if (last && last.getBoundingClientRect().bottom <= window.innerHeight - 8) {
        const main = document.querySelector("main");
        const atEnd = main && main.scrollHeight > main.clientHeight
          ? main.scrollTop + main.clientHeight >= main.scrollHeight - 4
          : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
        if (atEnd) current = last.id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [items]);

  // Stick below the page header when the header itself is sticky (it differs per page), else at the top.
  const [stickTop, setStickTop] = useState(0);
  useEffect(() => {
    const measure = () => {
      const header = document.querySelector("main header");
      setStickTop(header && getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().height : 0);
    };
    measure();
    window.addEventListener("resize", measure, { passive: true });
    return () => window.removeEventListener("resize", measure);
  }, []);

  // Keep the active chip visible in the row (scroll only the row, never the page).
  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>(`[data-section="${active}"]`);
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return;
    const a = chip.getBoundingClientRect();
    const left = row.scrollLeft + a.left - row.getBoundingClientRect().left - (row.clientWidth - a.width) / 2;
    row.scrollTo({ left: Math.max(0, left), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [active]);

  // Deep link (e.g. #danger): scroll there on arrival, and again while content above it is still loading.
  useEffect(() => {
    const id = hash.slice(1);
    if (!id || !items.some((i) => i.id === id)) return;
    const target = document.getElementById(id);
    if (!target) return;
    let userMoved = false;
    const stop = () => (userMoved = true);
    const go = () => !userMoved && target.scrollIntoView({ block: "start" });
    const frame = requestAnimationFrame(go);
    const ro = new ResizeObserver(go);
    ro.observe(target.parentElement ?? target);
    const done = setTimeout(() => ro.disconnect(), 1200);
    window.addEventListener("wheel", stop, { passive: true, once: true });
    window.addEventListener("touchstart", stop, { passive: true, once: true });
    window.addEventListener("keydown", stop, { once: true });
    setActive(id);
    lockUntil.current = Date.now() + 600;
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(done);
      ro.disconnect();
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
    // Only on arrival: clicks below scroll by themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = useCallback(
    (e: React.MouseEvent, id: string) => {
      const target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      const reduced = prefersReducedMotion();
      setActive(id);
      lockUntil.current = Date.now() + (reduced ? 100 : 700);
      target.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
      navigate({ pathname, search, hash: id }, { replace: true, preventScrollReset: true });
      // Move focus to the section so keyboard and screen reader users land there too.
      const heading = document.getElementById(`${id}-title`);
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    },
    [navigate, pathname, search],
  );

  const linkClass = (i: SectionLink, isActive: boolean) =>
    cn(
      "transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-soft-lime",
      isActive ? (i.danger ? "text-soft-red" : "text-paper") : i.danger ? "text-soft-red/70 hover:text-soft-red" : "text-fog hover:text-paper",
    );

  return (
    <>
      {/* lg up: sticky list beside the cards. */}
      <nav aria-label={label} className="sticky hidden self-start lg:block" style={{ top: stickTop + 24 }}>
        <ul className="space-y-0.5">
          {items.map((i) => {
            const isActive = i.id === active;
            return (
              <li key={i.id}>
                <a
                  href={`#${i.id}`}
                  onClick={(e) => go(e, i.id)}
                  aria-current={isActive ? "location" : undefined}
                  className={cn(
                    linkClass(i, isActive),
                    "relative flex h-8 items-center gap-2.5 rounded-[6px] px-2.5 text-[13px] font-[510] [&_svg]:size-4 [&_svg]:shrink-0",
                    isActive ? "bg-white/[0.06]" : "hover:bg-white/[0.03]",
                  )}
                >
                  {isActive && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-lime" aria-hidden="true" />}
                  <span aria-hidden="true" className="inline-flex">{i.icon}</span>
                  <span className="truncate">{i.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      {/* Below lg: a chip row that sticks under the page header and scrolls sideways. */}
      <nav
        aria-label={`${label} (compact)`}
        className="sticky z-10 -mx-(--gutter) -mt-2 mb-4 bg-carbon py-2 lg:hidden"
        style={{ top: stickTop ? stickTop : "env(safe-area-inset-top)" }}
      >
        <ul
          ref={chipsRef}
          className="flex snap-x scroll-px-(--gutter) gap-1.5 overflow-x-auto px-(--gutter) py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((i) => {
            const isActive = i.id === active;
            return (
              <li key={i.id} className="shrink-0 snap-start">
                <a
                  href={`#${i.id}`}
                  data-section={i.id}
                  onClick={(e) => go(e, i.id)}
                  aria-current={isActive ? "location" : undefined}
                  className={cn(
                    linkClass(i, isActive),
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-[510] whitespace-nowrap pointer-coarse:h-10 [&_svg]:size-3.5",
                    isActive ? "border-transparent bg-white/[0.08]" : "border-graphite",
                  )}
                >
                  <span aria-hidden="true" className="inline-flex">{i.icon}</span>
                  {i.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
