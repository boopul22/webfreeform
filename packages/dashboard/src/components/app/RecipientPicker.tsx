import { Link } from "react-router";
import type { LinkedEmail, RecipientDelivery } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Checkbox } from "../ui/checkbox";
import { Skeleton } from "../ui/skeleton";
import { EmailStatus } from "../ui/badge";

const DELIVERY_LABEL: Record<RecipientDelivery, string> = { to: "To", cc: "Cc", bcc: "Bcc" };

/**
 * Checkbox list of the owner's linked emails. Only verified ones can be picked; the plan caps how many.
 * With `delivery` + `onDeliveryChange`, each picked address also gets a To / Cc / Bcc choice (Settings).
 */
export function RecipientPicker({
  emails,
  value,
  onChange,
  limit,
  idPrefix = "rcpt",
  error,
  legend = "Send submissions to",
  loading = false,
  delivery,
  onDeliveryChange,
}: {
  emails: LinkedEmail[];
  value: string[];
  onChange: (ids: string[]) => void;
  limit: number;
  idPrefix?: string;
  error?: string | null;
  legend?: string;
  /** Linked emails are still loading: show skeleton rows at the real row height (not "No linked emails yet."). */
  loading?: boolean;
  /** Per-address role (missing = "to"). Shown only for picked addresses when there are two or more. */
  delivery?: Record<string, RecipientDelivery>;
  onDeliveryChange?: (id: string, role: RecipientDelivery) => void;
}) {
  const showRoles = !!delivery && !!onDeliveryChange && value.length > 1;
  // With one recipient allowed, picking another address swaps it in (radio behaviour) instead of
  // greying every other verified address out.
  const single = limit === 1;
  const atLimit = value.length >= limit;
  const ROW = "flex min-h-10 items-center gap-3 px-3 py-2 text-sm/5 pointer-coarse:min-h-11";
  return (
    // A fieldset defaults to min-inline-size: min-content; min-w-0 lets long emails truncate instead of
    // widening the page (shift audit P0-2).
    <fieldset className="min-w-0" aria-describedby={`${idPrefix}-hint`}>
      <legend className="mb-1.5 block text-sm/5 font-[510] text-mist">{legend}</legend>
      <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-[8px] shadow-card" aria-busy={loading || undefined}>
        {loading ? (
          <li className={ROW}>
            <Skeleton className="size-4 shrink-0" />
            <Skeleton className="h-3.5 w-48 max-w-[60%]" />
          </li>
        ) : (
          emails.length === 0 && <li className={cn(ROW, "text-fog")}>No linked emails yet.</li>
        )}
        {!loading &&
          emails.map((e) => {
            const usable = e.status === "verified";
            const checked = value.includes(e.id);
            const disabled = !usable || (!single && !checked && atLimit);
            const id = `${idPrefix}-${e.id}`;
            const change = (on: boolean) => onChange(single ? [e.id] : on ? [...value, e.id] : value.filter((x) => x !== e.id));
            return (
              <li key={e.id} className="flex items-center">
                <label
                  htmlFor={id}
                  className={cn(
                    ROW,
                    "min-w-0 flex-1 transition-colors duration-150 ease-[ease]",
                    disabled ? "cursor-not-allowed text-ash" : "cursor-pointer text-mist hover:bg-white/[0.03] active:bg-white/[0.05]",
                  )}
                >
                  {single ? (
                    <input
                      id={id}
                      type="radio"
                      name={`${idPrefix}-choice`}
                      className="size-4 shrink-0 accent-soft-lime"
                      checked={checked}
                      disabled={disabled && !checked}
                      onChange={() => change(true)}
                    />
                  ) : (
                    <Checkbox id={id} className="shrink-0" checked={checked} disabled={disabled && !checked} onChange={(ev) => change(ev.target.checked)} />
                  )}
                  <span className="min-w-0 flex-1 truncate text-start" dir="auto" title={e.email}>
                    {e.email}
                  </span>
                  {/* Picked rows are always verified: on phones the role picker takes the status's place. */}
                  <EmailStatus status={e.status} className={cn("shrink-0", showRoles && checked && "max-sm:hidden")} />
                </label>
                {showRoles && checked && (
                  <div className="shrink-0 pr-3">
                    <label htmlFor={`${id}-role`} className="sr-only">
                      Send as, {e.email}
                    </label>
                    <select
                      id={`${id}-role`}
                      value={delivery?.[e.id] ?? "to"}
                      onChange={(ev) => onDeliveryChange?.(e.id, ev.target.value as RecipientDelivery)}
                      className="h-8 w-16 rounded-[6px] border border-white/[0.08] bg-obsidian px-2 text-[13px] text-paper transition-colors duration-150 hover:border-white/[0.14] focus:border-mist focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soft-lime/60 pointer-coarse:h-11"
                    >
                      {(Object.keys(DELIVERY_LABEL) as RecipientDelivery[]).map((r) => (
                        <option key={r} value={r}>
                          {DELIVERY_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {/* Keeps the status column aligned with the rows that show a role picker. */}
                {showRoles && !checked && <div className="w-[76px] shrink-0 max-sm:hidden" aria-hidden="true" />}
              </li>
            );
          })}
      </ul>
      <p id={`${idPrefix}-hint`} className="mt-1.5 text-[12.5px] leading-5 text-fog">
        {single
          ? "Your plan sends each form to 1 address. Pick the one that should receive submissions."
          : `Your plan allows up to ${limit} recipients per form (${value.length} selected).`}{" "}
        Only verified addresses can be picked.{" "}
        {showRoles && "Cc addresses are listed on every copy. Bcc addresses are never shown. "}
        <Link
          to="/account/emails"
          className="text-mist underline-offset-2 transition-colors duration-150 ease-[ease] hover:text-paper hover:underline pointer-coarse:inline-block pointer-coarse:py-2"
        >
          Manage linked emails
        </Link>
      </p>
      {error && (
        <p role="alert" className="mt-1.5 text-[12.5px] leading-5 text-soft-red">
          {error}
        </p>
      )}
    </fieldset>
  );
}
