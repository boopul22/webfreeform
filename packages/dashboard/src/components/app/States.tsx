import { AlertCircle, Menu } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Link } from "react-router";
import { errorMessage } from "../../lib/api";
import { useMe } from "../../lib/queries";
import { usageState } from "../../lib/usage";
import { cn, fmtNumber } from "../../lib/utils";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { CardStack, DashedFrame } from "./Dashed";
import { useShell } from "./shell";

/**
 * Monthly usage, linking to Billing & usage. Quiet text ("3 / 500") while healthy; a pill only when the user
 * should act (nearing or over the limit). APP-FEEL §7b.
 */
export function UsageChip() {
  const me = useMe();
  if (!me.data) return null;
  const limit = me.data.plan.monthlySubmissions;
  const used = me.data.usage.submissions;
  const u = usageState(used, limit);
  const alert = u.tone === "warning" || u.tone === "danger";
  return (
    <Link
      to="/account/billing"
      className={cn(
        "inline-flex h-7 items-center gap-2 rounded-full text-[12.5px] font-[510] whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-soft-lime",
        alert ? "border px-2.5" : "px-1 text-fog hover:text-paper",
        u.tone === "warning" && "border-soft-amber/20 bg-soft-amber/[0.05] text-soft-amber hover:bg-soft-amber/[0.09]",
        u.tone === "danger" && "border-soft-red/20 bg-soft-red/[0.05] text-soft-red hover:bg-soft-red/[0.09]",
      )}
      title={`${u.label}: ${u.pct}% of this month's submissions used`}
      aria-label={`Submissions this month: ${fmtNumber(used)}${limit ? ` of ${fmtNumber(limit)}` : ""}, ${u.label}. Open billing and usage.`}
    >
      {alert && <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />}
      <span className="tabular-nums">
        {fmtNumber(used)}
        {limit ? <span className={alert ? "opacity-70" : "text-ash"}>{` / ${fmtNumber(limit)}`}</span> : null}
      </span>
    </Link>
  );
}

/**
 * The panel header (APP-FEEL §1, §7c): 52px (+ the status-bar inset on phones), title on the content edge, quiet
 * 28px actions and the usage chip right, hairline below. Bleeds to the panel edges and sticks to the top.
 * The sidebar collapse toggle lives in the sidebar; on phones a 44px menu button bleeds into the gutter so its
 * glyph sits on the content edge.
 */
export function PageHeader({
  title,
  actions,
  badge,
  leading,
  parent,
  nav,
}: {
  title: ReactNode;
  /** Sub-tabs shown inline in the header from md up (callers render their own copy below it on small screens). */
  nav?: ReactNode;
  actions?: ReactNode;
  badge?: ReactNode;
  /** Rendered before the title. Prefer `parent` for "back" navigation. */
  leading?: ReactNode;
  /** Breadcrumb parent, e.g. `{ label: "Forms", to: "/forms" }` renders "Forms / <title>". */
  parent?: { label: string; to: string };
}) {
  const shell = useShell();
  useEffect(() => {
    if (typeof title === "string" && title) document.title = `${title} · WebfreeForm`;
  }, [title]);
  return (
    <header className="bleed sticky top-0 z-20 mb-6 box-content flex h-[52px] items-center gap-2 border-b border-white/[0.06] bg-carbon px-gutter pt-[env(safe-area-inset-top)]">
      <Button variant="ghost" size="iconSm" className="-ml-3.5 size-11 shrink-0 pointer-coarse:size-11 lg:hidden" aria-label="Open menu" onClick={shell.openDrawer}>
        <Menu aria-hidden="true" />
      </Button>
      {leading}
      {parent ? (
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[15px] tracking-[-0.012em]">
          <Link
            to={parent.to}
            className="shrink-0 rounded-[4px] font-[510] text-fog transition-colors duration-150 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soft-lime max-sm:hidden"
          >
            {parent.label}
          </Link>
          <span className="text-ash max-sm:hidden" aria-hidden="true">
            /
          </span>
          <h1 dir="auto" title={typeof title === "string" ? title : undefined} className="min-w-[8rem] truncate text-start font-[590] text-paper">
            {title}
          </h1>
        </nav>
      ) : (
        <h1
          dir="auto"
          title={typeof title === "string" ? title : undefined}
          className="min-w-[8rem] truncate text-start text-[15px] font-[590] tracking-[-0.012em] text-paper"
        >
          {title}
        </h1>
      )}
      {badge}
      {nav && <div className="ml-4 hidden shrink-0 md:block">{nav}</div>}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {actions}
        <span className="hidden sm:contents">
          <UsageChip />
        </span>
      </div>
    </header>
  );
}

export function LoadingCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 py-2" aria-busy="true">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-4" style={{ width: `${90 - i * 15}%` }} />
      ))}
    </div>
  );
}

export function ErrorCard({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 py-4">
      <p className="flex items-center gap-2 text-sm text-soft-red" role="alert">
        <AlertCircle className="size-4" aria-hidden="true" />
        {errorMessage(error)}
      </p>
      {retry && (
        <Button variant="secondary" size="xs" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** APP-FEEL §5: small muted icon, one sentence, optional one small lime pill action. */
export function EmptyState({
  icon,
  title,
  children,
  action,
  secondaryAction,
  cards,
  framed = true,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  /** Optional illustration: three small stacked cards. Without it a lime icon tile is shown. */
  cards?: { icon: ReactNode; title: string; meta: string }[];
  /** Linear-style dashed frame around the state (default). */
  framed?: boolean;
}) {
  const body = (
    <div className={cn("flex flex-col items-center px-6 text-center", cards ? "py-14" : "py-12")}>
      {cards ? (
        <CardStack cards={cards} />
      ) : (
        <div className="mb-5 flex size-11 items-center justify-center rounded-[12px] bg-soft-lime/[0.08] text-soft-lime [&_svg]:size-5 [&_svg]:stroke-[1.75]" aria-hidden="true">
          {icon}
        </div>
      )}
      <h3 className="text-base font-[590] tracking-[-0.012em] text-paper">{title}</h3>
      {children && <div className="mt-2 max-w-md text-sm leading-relaxed text-fog">{children}</div>}
      {(action || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
  return framed ? <DashedFrame className="my-2">{body}</DashedFrame> : body;
}
