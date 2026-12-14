import type { Env } from "../env";
import { deliverableRecipients } from "../forms";
import type { RecipientDelivery } from "../app/features";
import { CONDITION_OPS, type ConditionOp, type RecipientCondition, type RecipientFrequency } from "../app/types";

/**
 * Email routing rules (W1-D). Each recipient of a form may have one condition on a submitted field. Rules:
 *
 * 1. A recipient without a condition gets every submission (the behaviour before W1-D).
 * 2. A recipient with a condition gets only the submissions that match it.
 * 3. Fallback: when no recipient matches, every To recipient gets the submission (and when the form has no
 *    deliverable To recipient left, every deliverable recipient does). A clean submission is never emailed to
 *    nobody.
 *
 * Routing decides WHO gets a submission; the recipient's frequency decides HOW: "instant" is one email per
 * submission (consumer.ts), "daily" lists it in the next daily digest (digest.ts) and never sends it instantly.
 * The `ccemail` field is outside routing: those addresses are added by the consumer as before.
 */

export interface RoutingRecipient {
  addressId: string;
  email: string;
  delivery: RecipientDelivery;
  condition: RecipientCondition | null;
  frequency: RecipientFrequency;
}

/** Lower case, NFKC, spaces collapsed and trimmed: "  Sales " and "sales" compare equal. */
export function normaliseValue(s: string): string {
  return s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

/** The submitted value of `name`: exact field name first, then the first field whose name matches ignoring case. */
export function fieldValue(fields: Record<string, string>, name: string): string | undefined {
  if (Object.hasOwn(fields, name)) return fields[name];
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(fields)) if (k.toLowerCase() === want) return v;
  return undefined;
}

export function matchesCondition(c: RecipientCondition, fields: Record<string, string>): boolean {
  const raw = fieldValue(fields, c.field);
  const value = normaliseValue(typeof raw === "string" ? raw : "");
  const want = normaliseValue(c.value ?? "");
  switch (c.op) {
    case "is":
      return value === want;
    case "is_not":
      return value !== want;
    case "contains":
      return want !== "" && value.includes(want);
    case "is_empty":
      return value === "";
    case "is_not_empty":
      return value !== "";
    default:
      return false; // unknown operator: never matches (the fallback still delivers)
  }
}

/**
 * Who gets this submission. Returns the recipients that match (no condition = always matches); when none do,
 * the fallback set (every To recipient, else everyone) with `fallback: true`.
 */
export function routeSubmission<T extends Pick<RoutingRecipient, "delivery" | "condition">>(
  recipients: readonly T[],
  fields: Record<string, string>,
): { targets: T[]; fallback: boolean } {
  const matched = recipients.filter((r) => !r.condition || matchesCondition(r.condition, fields));
  if (matched.length > 0 || recipients.length === 0) return { targets: matched, fallback: false };
  const to = recipients.filter((r) => r.delivery === "to");
  return { targets: to.length > 0 ? to : [...recipients], fallback: true };
}

/** A stored condition, or null when the columns are empty or invalid (an invalid row never blocks delivery). */
export function conditionFromRow(field: string | null, op: string | null, value: string | null): RecipientCondition | null {
  if (!field || !op || !(CONDITION_OPS as readonly string[]).includes(op)) return null;
  return { field, op: op as ConditionOp, value: value ?? null };
}

/**
 * The form's deliverable recipients (deliverableRecipients: verified, subscribed, not bounced or suppressed) with
 * their role, condition and frequency.
 */
export async function routingRecipients(env: Env, formId: string): Promise<RoutingRecipient[]> {
  const deliverable = await deliverableRecipients(env, formId);
  if (deliverable.length === 0) return [];
  const { results } = await env.DB.prepare(
    `SELECT address_id, delivery, cond_field, cond_op, cond_value, frequency FROM form_recipients WHERE form_id = ?1`,
  )
    .bind(formId)
    .all<{ address_id: string; delivery: string; cond_field: string | null; cond_op: string | null; cond_value: string | null; frequency: string }>();
  const byId = new Map(results.map((r) => [r.address_id, r]));
  return deliverable.map((d) => {
    const r = byId.get(d.addressId);
    return {
      addressId: d.addressId,
      email: d.email,
      delivery: r?.delivery === "cc" || r?.delivery === "bcc" ? r.delivery : "to",
      condition: r ? conditionFromRow(r.cond_field, r.cond_op, r.cond_value) : null,
      frequency: r?.frequency === "daily" ? "daily" : "instant",
    };
  });
}

/** Recipients that get an instant email for this submission (routed, frequency "instant"). */
export function instantTargets(recipients: readonly RoutingRecipient[], fields: Record<string, string>): RoutingRecipient[] {
  return routeSubmission(recipients, fields).targets.filter((r) => r.frequency === "instant");
}
