import type { IntegrationType } from "../app/types";
import { htmlEmail, type RenderedEmail } from "../email/templates/layout";
import type { Env } from "../env";
import { sendEmail } from "../mailer";

export const TYPE_LABEL: Record<IntegrationType, string> = {
  webhook: "Webhook",
  slack: "Slack",
  discord: "Discord",
  telegram: "Telegram",
  google_sheets: "Google Sheets",
};

/**
 * Reasons an integration may give for switching itself off, written by us (deliver.ts and each integration
 * module). Anything else (a provider's error text from the test route, say) is replaced with a fixed sentence, so
 * the alert never carries a raw provider response, a resource id, a stack trace or submission data.
 */
export const KNOWN_DISABLE_REASONS: ReadonlySet<string> = new Set([
  "It failed 50 times in a row.",
  "Slack says this webhook no longer works.",
  "Discord says this webhook no longer exists.",
  "The bot can no longer post to this chat.",
  "The spreadsheet was deleted or access to it was removed.",
  "Google access was revoked. Connect the Google account again.",
]);
const GENERIC_REASON = "It kept failing. The delivery log in the dashboard shows the details.";

export const safeDisableReason = (reason: string) => (KNOWN_DISABLE_REASONS.has(reason.trim()) ? reason.trim() : GENERIC_REASON);

/** At most one alert per integration per day (W1-E): an integration switched back on that fails again is quiet. */
export const NOTICE_WINDOW_SECONDS = 86_400;

/**
 * Sent to the account owner when an integration switches itself off. Every value is escaped by htmlEmail. The
 * subject is stable per integration (form name and type only) so repeats group together.
 */
export function integrationDisabledEmail(o: { appName: string; formName: string; type: IntegrationType; reason: string; url: string }): RenderedEmail {
  const label = TYPE_LABEL[o.type];
  const formName = o.formName.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").slice(0, 80);
  const subject = `${label} for "${formName}" was switched off`;
  const p1 = `We switched off the ${label} integration on your form "${formName}". ${safeDisableReason(o.reason)}`;
  const p2 = "New submissions are still stored and emailed as usual. Fix the problem, then switch the integration back on in the form's Integrations tab.";
  const footer = "You get at most one of these emails a day for each integration.";
  return {
    subject,
    text: [p1, "", p2, "", `Integrations: ${o.url}`, "", footer].join("\n"),
    html: htmlEmail({ appName: o.appName, paragraphs: [p1, p2], cta: { label: "Open integrations", url: o.url }, footer: [footer] }),
  };
}

export function dashboardOrigin(env: Env, fallback?: string | null): string | null {
  if (env.APP_ORIGIN) return new URL(env.APP_ORIGIN).origin;
  if (env.APP_HOST) return `https://${env.APP_HOST}`;
  return fallback ?? null;
}

export async function notifyIntegrationDisabled(
  env: Env,
  o: { email: string | null; formId: string; formName: string; type: IntegrationType; reason: string; origin?: string | null; integrationId?: string },
): Promise<void> {
  if (!o.email) return;
  if (o.integrationId && !(await firstNoticeToday(env, o.integrationId))) return;
  const origin = dashboardOrigin(env, o.origin) ?? "";
  const mail = integrationDisabledEmail({
    appName: env.APP_NAME || "WebfreeForm",
    formName: o.formName,
    type: o.type,
    reason: o.reason,
    url: `${origin}/forms/${o.formId}/integrations`,
  });
  const res = await sendEmail(env, { from: { email: env.MAIL_FROM, name: env.APP_NAME || "WebfreeForm" }, to: o.email, ...mail });
  if (!res.ok) console.error("integration notice failed", res.error.slice(0, 120));
}

/**
 * True the first time in NOTICE_WINDOW_SECONDS for this integration (a KV marker). If KV cannot be read the alert
 * is sent: a missed alert is worse than a repeated one.
 */
async function firstNoticeToday(env: Env, integrationId: string): Promise<boolean> {
  const key = `notice:integration:${integrationId}`;
  try {
    if (await env.CACHE.get(key)) return false;
    await env.CACHE.put(key, "1", { expirationTtl: NOTICE_WINDOW_SECONDS });
  } catch {
    /* send anyway */
  }
  return true;
}
