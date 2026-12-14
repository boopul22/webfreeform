import { useQuery } from "@tanstack/react-query";
import { BarChart3, ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Collapse } from "../../../components/app/Collapse";
import { Skeleton } from "../../../components/ui/skeleton";
import { api, errorMessage, type FormInsights } from "../../../lib/api";
import { qk } from "../../../lib/queries";
import { cn, fmtNumber } from "../../../lib/utils";
import { countryName } from "./shared";

const OPEN_KEY = "wff.insights.open";
/** Clean = the brand lime; spam = a mid grey (checked for separation and contrast on the dark surface). */
const CLEAN = "#d3d9a4";
const SPAM = "#686c74";

function useRemembered(key: string, initial: boolean) {
  const [v, setV] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : raw === "1";
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, v ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [key, v]);
  return [v, setV] as const;
}

const dayLabel = (date: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString(undefined, opts);
};

/**
 * Insights for one form: submissions per day for the last 30 days (spam stacked on top, lighter), the top 5
 * countries and the top 5 sources. Collapsible; the open state is remembered in this browser.
 */
export function InsightsCard({ formId }: { formId: string }) {
  const [open, setOpen] = useRemembered(OPEN_KEY, true);
  const bodyId = useId();
  const tz = -new Date().getTimezoneOffset();
  const q = useQuery({
    queryKey: [...qk.insights(formId), tz],
    queryFn: () => api.forms.insights(formId, tz),
    enabled: open,
    staleTime: 60_000,
  });
  const data = q.data?.insights;
  return (
    <section aria-labelledby={`${bodyId}-h`} className="rounded-[10px] shadow-card">
      <h2 id={`${bodyId}-h`} className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-2 rounded-[10px] px-4 py-2.5 text-left text-sm font-[590] text-paper transition-colors duration-150 hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-soft-lime/60"
        >
          <BarChart3 className="size-4 text-fog" aria-hidden="true" />
          Insights
          <span className="font-[510] text-fog">
            {data ? `· ${fmtNumber(data.totals.clean)} in the last 30 days` : "· Last 30 days"}
          </span>
          <ChevronDown
            className={cn("ml-auto size-4 text-fog transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </h2>
      <Collapse open={open} id={bodyId}>
        <div className="border-t border-white/[0.06] px-4 pt-3 pb-4">
          {q.isError ? (
            <p role="alert" className="text-sm text-soft-red">
              {errorMessage(q.error)}
            </p>
          ) : !data ? (
            <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]" aria-busy="true">
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
            </div>
          ) : (
            <InsightsBody data={data} />
          )}
        </div>
      </Collapse>
    </section>
  );
}

function InsightsBody({ data }: { data: FormInsights }) {
  const [table, setTable] = useState(false);
  const hasSpam = data.totals.spam > 0;
  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-fog">
          <h3 className="font-[510] text-mist">Per day</h3>
          <Legend color={CLEAN} label="Inbox" />
          {hasSpam && <Legend color={SPAM} label="Spam" />}
          <button
            type="button"
            className="ml-auto underline-offset-2 transition-colors duration-150 hover:text-paper hover:underline"
            aria-pressed={table}
            onClick={() => setTable(!table)}
          >
            {table ? "Show chart" : "Show as table"}
          </button>
        </div>
        {table ? <DaysTable data={data} /> : <DaysChart data={data} />}
        {data.capped && <p className="mt-1.5 text-[12px] text-fog">Counts cover the most recent 20,000 submissions.</p>}
      </div>
      <TopList
        title="Top countries"
        empty="No country recorded yet."
        rows={data.countries.map((c) => ({ key: c.country, label: countryName(c.country), count: c.count }))}
        total={data.totals.clean}
      />
      <TopList
        title="Top sources"
        empty="No UTM tags or referrers yet."
        rows={data.sources.map((s) => ({ key: s.source, label: s.source, count: s.count }))}
        total={data.totals.clean}
        footer={data.direct > 0 ? `${fmtNumber(data.direct)} direct or unknown` : undefined}
      />
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2 rounded-[2px]" style={{ background: color }} aria-hidden="true" />
      {label}
    </span>
  );
}

const W = 600;
const H = 112;
const AXIS = 16;

/** Stacked bars, one per day: inbox from the baseline, spam above with a 2px gap. Hover or focus shows the counts. */
function DaysChart({ data }: { data: FormInsights }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.days.map((d) => d.clean + d.spam));
  const slot = W / data.days.length;
  const bar = Math.max(4, slot - 4);
  const plot = H - AXIS;
  const busiest = useMemo(() => data.days.reduce((a, d) => (d.clean > a.clean ? d : a), data.days[0]!), [data.days]);
  const summary =
    data.totals.clean === 0 && data.totals.spam === 0
      ? "No submissions in the last 30 days."
      : `${fmtNumber(data.totals.clean)} submissions and ${fmtNumber(data.totals.spam)} spam in the last 30 days. Busiest day ${dayLabel(busiest.date)} with ${fmtNumber(busiest.clean)}.`;
  const shown = hover === null ? null : data.days[hover];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-28 w-full" role="img" aria-label={summary} preserveAspectRatio="none" onMouseLeave={() => setHover(null)}>
        <line x1={0} x2={W} y1={plot + 0.5} y2={plot + 0.5} stroke="rgba(255,255,255,0.08)" vectorEffect="non-scaling-stroke" />
        {data.days.map((d, i) => {
          const x = i * slot + (slot - bar) / 2;
          const hc = (d.clean / max) * (plot - 2);
          const hs = (d.spam / max) * (plot - 2);
          const gap = d.clean > 0 && d.spam > 0 ? 2 : 0;
          const r = Math.min(2, bar / 2);
          return (
            <g key={d.date} opacity={hover === null || hover === i ? 1 : 0.45} className="transition-opacity duration-150 motion-reduce:transition-none">
              {d.clean > 0 && <rect x={x} y={plot - hc} width={bar} height={Math.max(1, hc)} rx={r} fill={CLEAN} />}
              {d.spam > 0 && <rect x={x} y={plot - hc - gap - hs} width={bar} height={Math.max(1, hs)} rx={r} fill={SPAM} />}
              {/* Hit target: the whole column, taller than the mark. */}
              <rect x={i * slot} y={0} width={slot} height={plot} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      <div className="flex justify-between text-[11.5px] text-ash tabular-nums" aria-hidden="true">
        <span>{dayLabel(data.days[0]!.date)}</span>
        <span>{dayLabel(data.days[15]!.date)}</span>
        <span>Today</span>
      </div>
      {shown && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-[8px] border border-white/[0.08] bg-obsidian px-2.5 py-1.5 text-[12px] whitespace-nowrap text-mist shadow-[0_8px_24px_rgb(0_0_0/0.5)]"
          style={{ left: `${((hover! + 0.5) / data.days.length) * 100}%` }}
          aria-hidden="true"
        >
          <div className="font-[510] text-paper">{dayLabel(shown.date, { weekday: "short", day: "numeric", month: "short" })}</div>
          <div className="tabular-nums">
            {fmtNumber(shown.clean)} inbox{shown.spam > 0 ? ` · ${fmtNumber(shown.spam)} spam` : ""}
          </div>
        </div>
      )}
    </div>
  );
}

function DaysTable({ data }: { data: FormInsights }) {
  return (
    <div className="max-h-48 overflow-y-auto overscroll-contain rounded-[8px] shadow-card">
      <table className="w-full text-[12.5px] tabular-nums">
        <caption className="sr-only">Submissions per day, last 30 days</caption>
        <thead>
          <tr className="text-left text-fog">
            <th scope="col" className="px-3 py-1.5 font-[510]">
              Day
            </th>
            <th scope="col" className="px-3 py-1.5 text-right font-[510]">
              Inbox
            </th>
            <th scope="col" className="px-3 py-1.5 text-right font-[510]">
              Spam
            </th>
          </tr>
        </thead>
        <tbody>
          {[...data.days].reverse().map((d) => (
            <tr key={d.date} className="border-t border-white/[0.06] text-mist">
              <th scope="row" className="px-3 py-1 text-left font-normal">
                {dayLabel(d.date, { weekday: "short", day: "numeric", month: "short" })}
              </th>
              <td className="px-3 py-1 text-right">{fmtNumber(d.clean)}</td>
              <td className="px-3 py-1 text-right">{fmtNumber(d.spam)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TopList({ title, rows, total, empty, footer }: { title: string; rows: { key: string; label: string; count: number }[]; total: number; empty: string; footer?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-[12.5px] font-[510] text-mist">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-[12.5px] text-fog">{empty}</p>
      ) : (
        <ol className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.key} className="text-[12.5px]">
              <div className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-mist" title={r.label} dir="auto">
                  {r.label}
                </span>
                <span className="shrink-0 text-fog tabular-nums">
                  {fmtNumber(r.count)}
                  {total > 0 && <span className="sr-only"> of {fmtNumber(total)}</span>}
                </span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-white/[0.05]" aria-hidden="true">
                <div className="h-1 rounded-full" style={{ width: `${(r.count / max) * 100}%`, background: CLEAN, opacity: 0.7 }} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {footer && <p className="mt-2 text-[12px] text-fog">{footer}</p>}
    </div>
  );
}
