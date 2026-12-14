import { SectionCard } from "../../components/app/Status";
import { PlansCard } from "../../components/billing/PlansCard";
import { ErrorCard, LoadingCard } from "../../components/app/States";
import type { MeData } from "../../lib/api";
import { useMe, usageResetDate } from "../../lib/queries";
import { Badge } from "../../components/ui/badge";
import { usageState } from "../../lib/usage";
import { cn, fmtDate, fmtNumber } from "../../lib/utils";

export function UsageMeter({ me }: { me: MeData }) {
  const limit = me.plan.monthlySubmissions;
  const used = me.usage.submissions;
  const u = usageState(used, limit);
  const pct = u.pct;
  const tone = u.bar;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-sm/5 text-mist">
          <span className="text-xl/7 font-[510] text-paper tabular-nums">{fmtNumber(used)}</span>
          {limit ? ` / ${fmtNumber(limit)} submissions` : " submissions (no limit)"}
        </span>
        {u.tone === "success" || u.tone === "info" ? (
          <span className="text-[13px]/5 text-fog tabular-nums">{pct}% used</span>
        ) : (
          <Badge variant={u.tone} dot className="self-center">
            {u.label} · {pct}%
          </Badge>
        )}
      </div>
      {limit !== null && (
        <div
          className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.08]"
          role="progressbar"
          aria-label="Submissions used this month"
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
        >
          <div className={cn("h-full origin-left rounded-full transition-transform duration-300 ease-(--ease-out)", tone)} style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      )}
      <p className="mt-2 text-[13px]/5 text-fog">Resets {fmtDate(usageResetDate(me.usage.month).getTime(), false)}</p>
    </div>
  );
}

/** Stats share one 4-column grid (gap 16) so values line up between the plan and usage sections. */
const STATS = "grid grid-cols-2 gap-4 sm:grid-cols-4";

export default function Billing() {
  const me = useMe();
  if (me.isLoading) return <LoadingCard />;
  if (me.isError || !me.data) return <ErrorCard error={me.error} retry={() => me.refetch()} />;
  const { plan, usage } = me.data;
  return (
    <>
      <SectionCard title={`${plan.name} plan`} description="Your current plan and its limits.">
        <dl className={STATS}>
          <Stat label="Submissions / month" value={plan.monthlySubmissions === null ? "Unlimited" : fmtNumber(plan.monthlySubmissions)} />
          <Stat label="Recipients per form" value={String(plan.recipientsPerForm)} />
          <Stat label="Forms" value={plan.maxForms === null ? "Unlimited" : String(plan.maxForms)} />
          <Stat label="Kept for" value={plan.defaultRetentionDays ? `${plan.defaultRetentionDays} days` : "Forever"} />
        </dl>
      </SectionCard>

      <SectionCard title="Usage this month" description="Counted per calendar month (UTC). Spam is not counted against your limit.">
        <UsageMeter me={me.data} />
        <dl className={STATS}>
          <Stat label="Spam caught" value={fmtNumber(usage.spam)} />
          <Stat label="Emails sent" value={fmtNumber(usage.emailsSent)} />
        </dl>
      </SectionCard>

      <PlansCard me={me.data} />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[13px]/5 text-fog">{label}</dt>
      <dd className="mt-1 text-[15px]/5 font-[510] text-paper tabular-nums">{value}</dd>
    </div>
  );
}
