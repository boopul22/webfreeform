import {
  CONDITION_LIMITS,
  CONDITION_OPS,
  CONDITION_OPS_WITH_VALUE,
  type ConditionOp,
  type RecipientCondition,
  type RecipientFrequency,
} from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

export interface RuleDraft {
  condition: RecipientCondition | null;
  frequency: RecipientFrequency;
}

const OP_LABEL: Record<ConditionOp, string> = {
  is: "is",
  is_not: "is not",
  contains: "contains",
  is_empty: "is empty",
  is_not_empty: "is not empty",
};

/** Same look as the To / Cc / Bcc picker in RecipientPicker. */
const SELECT =
  "h-8 rounded-[6px] border border-white/[0.08] bg-obsidian px-2 text-[13px] text-paper transition-colors duration-150 hover:border-white/[0.14] " +
  "focus:border-mist focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soft-lime/60 pointer-coarse:h-11";

/** A condition is complete when it names a field and, for is / is not / contains, a value. */
export const conditionComplete = (c: RecipientCondition | null) =>
  !c || (c.field.trim() !== "" && (!CONDITION_OPS_WITH_VALUE.includes(c.op) || (c.value ?? "").trim() !== ""));

/**
 * W1-D: per recipient, "Only when…" condition and Instant / Daily digest. One row per picked recipient, below the
 * recipient picker. Field names come from the form's recent submissions; any other name can be typed.
 */
export function RecipientRules({
  rows,
  rules,
  onChange,
  fieldNames,
  showConditions,
  showDigest,
  idPrefix = "s-rule",
  error,
}: {
  rows: { id: string; email: string }[];
  rules: Record<string, RuleDraft>;
  onChange: (id: string, rule: RuleDraft) => void;
  fieldNames: string[];
  showConditions: boolean;
  showDigest: boolean;
  idPrefix?: string;
  error?: string | null;
}) {
  if (rows.length === 0 || (!showConditions && !showDigest)) return null;
  const listId = `${idPrefix}-fields`;
  return (
    <fieldset className="min-w-0" aria-describedby={`${idPrefix}-hint`}>
      <legend className="mb-1.5 block text-sm/5 font-[510] text-mist">Who gets what</legend>
      <datalist id={listId}>
        {fieldNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-[8px] shadow-card">
        {rows.map((r) => {
          const rule = rules[r.id] ?? { condition: null, frequency: "instant" as const };
          const c = rule.condition;
          const set = (next: Partial<RuleDraft>) => onChange(r.id, { ...rule, ...next });
          const setCond = (next: Partial<RecipientCondition>) => c && set({ condition: { ...c, ...next } });
          const needsValue = c ? CONDITION_OPS_WITH_VALUE.includes(c.op) : false;
          const id = `${idPrefix}-${r.id}`;
          return (
            <li key={r.id} className="space-y-2 px-3 py-2.5">
              <div className="flex min-h-8 items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-sm/5 text-mist" dir="auto" title={r.email}>
                  {r.email}
                </span>
                {showDigest && (
                  <>
                    <label htmlFor={`${id}-freq`} className="sr-only">
                      How {r.email} gets submissions
                    </label>
                    <select
                      id={`${id}-freq`}
                      value={rule.frequency}
                      onChange={(e) => set({ frequency: e.target.value as RecipientFrequency })}
                      className={cn(SELECT, "w-32 shrink-0")}
                    >
                      <option value="instant">Instant</option>
                      <option value="daily">Daily digest</option>
                    </select>
                  </>
                )}
              </div>
              {showConditions &&
                (c ? (
                  <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]">
                    <label htmlFor={`${id}-field`} className="sr-only">
                      Only when this field, for {r.email}
                    </label>
                    <Input
                      id={`${id}-field`}
                      list={listId}
                      value={c.field}
                      onChange={(e) => setCond({ field: e.target.value })}
                      maxLength={CONDITION_LIMITS.field}
                      placeholder="Field name"
                      autoComplete="off"
                      spellCheck={false}
                      className="h-8 text-[13px]"
                      aria-invalid={c.field.trim() === "" || undefined}
                    />
                    <label htmlFor={`${id}-op`} className="sr-only">
                      Condition
                    </label>
                    <select
                      id={`${id}-op`}
                      value={c.op}
                      onChange={(e) => {
                        const op = e.target.value as ConditionOp;
                        setCond({ op, value: CONDITION_OPS_WITH_VALUE.includes(op) ? (c.value ?? "") : null });
                      }}
                      className={cn(SELECT, "w-full sm:w-32")}
                    >
                      {CONDITION_OPS.map((op) => (
                        <option key={op} value={op}>
                          {OP_LABEL[op]}
                        </option>
                      ))}
                    </select>
                    {needsValue ? (
                      <>
                        <label htmlFor={`${id}-value`} className="sr-only">
                          Value
                        </label>
                        <Input
                          id={`${id}-value`}
                          value={c.value ?? ""}
                          onChange={(e) => setCond({ value: e.target.value })}
                          maxLength={CONDITION_LIMITS.value}
                          placeholder="Value"
                          autoComplete="off"
                          className="h-8 text-[13px]"
                          aria-invalid={(c.value ?? "").trim() === "" || undefined}
                        />
                      </>
                    ) : (
                      <span className="max-sm:hidden" aria-hidden="true" />
                    )}
                    <Button type="button" variant="ghost" size="sm" onClick={() => set({ condition: null })}>
                      Remove
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-[12.5px] text-fog">
                    <span>Gets every submission.</span>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto text-[12.5px]"
                      onClick={() => set({ condition: { field: fieldNames[0] ?? "", op: "is", value: "" } })}
                    >
                      Only when…
                    </Button>
                  </div>
                ))}
            </li>
          );
        })}
      </ul>
      <p id={`${idPrefix}-hint`} className="mt-1.5 text-[12.5px] leading-5 text-fog">
        {showConditions && "A recipient with a condition only gets matching submissions. Matching ignores case. If no one matches, everyone on To gets it. "}
        {showDigest && "Daily digest sends one email a day listing that day's submissions instead of one email each."}
      </p>
      {error && (
        <p role="alert" className="mt-1.5 text-[12.5px] leading-5 text-soft-red">
          {error}
        </p>
      )}
    </fieldset>
  );
}
