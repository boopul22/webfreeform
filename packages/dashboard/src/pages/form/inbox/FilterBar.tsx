import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../components/ui/select";
import { LEAD_STATUSES, type LeadStatus, type SubmissionFilters } from "../../../lib/api";
import { isoDay, LEAD_LABEL, personName, useAssignees } from "./shared";

export type DatePreset = "any" | "today" | "7d" | "30d" | "custom";
/** The filter bar's own state; turned into server filters by toServerFilters. */
export interface FilterState {
  date: DatePreset;
  /** 'YYYY-MM-DD' local dates for the custom range (both inclusive). */
  fromDay: string;
  toDay: string;
  field: string;
  fieldQ: string;
  lead: LeadStatus | "none" | "";
  assignee: string;
}
export const EMPTY_FILTERS: FilterState = { date: "any", fromDay: "", toDay: "", field: "", fieldQ: "", lead: "", assignee: "" };

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d).getTime() : undefined;
};

/** Local-day boundaries in ms; the server turns them into an id range. */
export function toServerFilters(f: FilterState, now = new Date()): Omit<SubmissionFilters, "show"> {
  const out: Omit<SubmissionFilters, "show"> = {};
  const today = startOfDay(now);
  if (f.date === "today") out.from = today;
  else if (f.date === "7d") out.from = today - 6 * 86_400_000;
  else if (f.date === "30d") out.from = today - 29 * 86_400_000;
  else if (f.date === "custom") {
    const from = f.fromDay ? parseDay(f.fromDay) : undefined;
    const to = f.toDay ? parseDay(f.toDay) : undefined;
    if (from !== undefined) out.from = from;
    if (to !== undefined) out.to = to + 86_400_000; // inclusive end day
  }
  if (f.field) {
    out.field = f.field;
    if (f.fieldQ.trim()) out.fieldQ = f.fieldQ.trim();
  }
  if (f.lead) out.lead = f.lead;
  if (f.assignee) out.assignee = f.assignee;
  return out;
}

export const activeFilterCount = (f: FilterState) =>
  (f.date !== "any" ? 1 : 0) + (f.field ? 1 : 0) + (f.lead ? 1 : 0) + (f.assignee ? 1 : 0);

const ANY = "__any";
const LABEL = "mb-1 block text-[12px] font-[510] text-fog";

/**
 * Date range, "field contains", lead status and assignee. They combine with the search box; the server applies
 * them inside the same 2,000-row window as search (the date range narrows the window itself).
 */
export function FilterBar({
  value,
  onChange,
  fields,
  leads,
}: {
  value: FilterState;
  onChange: (f: FilterState) => void;
  /** Field names seen in the loaded submissions. */
  fields: string[];
  leads: boolean;
}) {
  const people = useAssignees();
  // The field text is typed: apply it after a short pause, like the search box.
  const [text, setText] = useState(value.fieldQ);
  useEffect(() => setText(value.fieldQ), [value.fieldQ]);
  useEffect(() => {
    if (text === value.fieldQ) return;
    const t = window.setTimeout(() => onChange({ ...value, fieldQ: text }), 300);
    return () => window.clearTimeout(t);
  }, [text, value, onChange]);
  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });
  const fieldNames = value.field && !fields.includes(value.field) ? [value.field, ...fields] : fields;
  const today = isoDay(new Date());

  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-end gap-x-3 gap-y-2.5 rounded-[10px] px-3 py-3 shadow-card">
      <div className="w-40">
        <label className={LABEL} htmlFor="flt-date">
          Date
        </label>
        <Select value={value.date} onValueChange={(v) => set({ date: v as DatePreset })}>
          <SelectTrigger id="flt-date" className="h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any time</SelectItem>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="7d">Last 7 days</SelectItem>
            <SelectItem value="30d">Last 30 days</SelectItem>
            <SelectItem value="custom">Custom range</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {value.date === "custom" && (
        <>
          <div className="w-40">
            <label className={LABEL} htmlFor="flt-from">
              From
            </label>
            <Input id="flt-from" type="date" className="h-8" max={value.toDay || today} value={value.fromDay} onChange={(e) => set({ fromDay: e.target.value })} />
          </div>
          <div className="w-40">
            <label className={LABEL} htmlFor="flt-to">
              To
            </label>
            <Input id="flt-to" type="date" className="h-8" min={value.fromDay || undefined} max={today} value={value.toDay} onChange={(e) => set({ toDay: e.target.value })} />
          </div>
        </>
      )}
      <div className="w-44">
        <label className={LABEL} htmlFor="flt-field">
          Field
        </label>
        <Select value={value.field || ANY} onValueChange={(v) => set({ field: v === ANY ? "" : v, ...(v === ANY ? { fieldQ: "" } : {}) })}>
          <SelectTrigger id="flt-field" className="h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Any field</SelectItem>
            {fieldNames.map((f) => (
              <SelectItem key={f} value={f}>
                <span className="max-w-56 truncate">{f}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {value.field && (
        <div className="w-48">
          <label className={LABEL} htmlFor="flt-contains">
            Contains
          </label>
          <Input
            id="flt-contains"
            className="h-8"
            placeholder="Any value"
            maxLength={40}
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onChange({ ...value, fieldQ: text });
              }
            }}
          />
        </div>
      )}
      {leads && (
        <div className="w-36">
          <label className={LABEL} htmlFor="flt-lead">
            Lead status
          </label>
          <Select value={value.lead || ANY} onValueChange={(v) => set({ lead: v === ANY ? "" : (v as FilterState["lead"]) })}>
            <SelectTrigger id="flt-lead" className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any status</SelectItem>
              {LEAD_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {LEAD_LABEL[s]}
                </SelectItem>
              ))}
              <SelectItem value="none">No status</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
      {leads && (
        <div className="w-44">
          <label className={LABEL} htmlFor="flt-assignee">
            Assignee
          </label>
          <Select value={value.assignee || ANY} onValueChange={(v) => set({ assignee: v === ANY ? "" : v })}>
            <SelectTrigger id="flt-assignee" className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Anyone</SelectItem>
              {people.map((p) => (
                <SelectItem key={p.userId} value={p.userId}>
                  <span className="max-w-56 truncate">{personName(p)}</span>
                </SelectItem>
              ))}
              <SelectItem value="none">Unassigned</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
      <Button variant="ghost" size="xs" className="mb-0.5" disabled={activeFilterCount(value) === 0} onClick={() => onChange(EMPTY_FILTERS)}>
        <X aria-hidden="true" /> Clear filters
      </Button>
    </div>
  );
}
