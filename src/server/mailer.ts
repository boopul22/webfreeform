import { isDev, type Env } from "./env";
import { newId } from "./ids";

export interface OutboundEmail {
  from: { email: string; name?: string };
  to: string; // always exactly one recipient
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
}

export type SendResult = { ok: true; messageId?: string } | { ok: false; permanent: boolean; error: string };

/** Development: write to dev_outbox so the dev site shows what would be sent. Production: Cloudflare Email Sending. */
export async function sendEmail(env: Env, m: OutboundEmail): Promise<SendResult> {
  if (isDev(env)) {
    const id = newId("msg");
    await env.DB.prepare(
      `INSERT INTO dev_outbox (id, to_email, from_header, reply_to, subject, text_body, html_body, headers, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
      .bind(
        id,
        m.to,
        m.from.name ? `${m.from.name} <${m.from.email}>` : m.from.email,
        m.replyTo ?? null,
        m.subject,
        m.text,
        m.html ?? null,
        JSON.stringify(m.headers ?? {}),
        Date.now(),
      )
      .run();
    return { ok: true, messageId: id };
  }
  try {
    const res = await env.EMAIL.send({
      from: m.from,
      to: m.to,
      replyTo: m.replyTo,
      subject: m.subject,
      text: m.text,
      html: m.html,
      headers: m.headers,
    });
    return { ok: true, messageId: res?.messageId };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : undefined;
    return { ok: false, permanent: isPermanentForRecipient(code), error: code ? `${code}: ${error}` : error };
  }
}

/**
 * Only an error that says this recipient can never receive mail marks the address as bounced.
 * Codes from https://developers.cloudflare.com/email-service/api/send-emails/workers-api/ (error codes table).
 * Account or setup problems (E_SENDER_*, E_RECIPIENT_PLAN_RESTRICTED, E_ACCOUNT_SUSPENDED), capacity
 * (E_RATE_LIMIT_EXCEEDED, E_DAILY_LIMIT_EXCEEDED, E_INTERNAL_SERVER_ERROR) and unknown errors are retried:
 * they are our problem, never the customer's address. Cloudflare reports real hard bounces itself and
 * suppresses those addresses, which then fail here with E_RECIPIENT_SUPPRESSED.
 */
export function isPermanentForRecipient(code: string | undefined): boolean {
  return code === "E_RECIPIENT_SUPPRESSED";
}

/**
 * From display name: first non-empty of the submission's from_name, the form's from_name, the app name.
 * Control characters, quotes, angle brackets, "@" and bidi overrides are removed; max 80 characters. Without "@" a
 * submitter cannot make the name read like a trusted address ("security@yourbank.com" <notifications@...>).
 */
export function senderDisplayName(...candidates: (string | null | undefined)[]): string {
  for (const c of candidates) {
    const clean = (c ?? "")
      .replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " ")
      .replace(/[<>"\\@]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80)
      .trim();
    if (clean) return clean;
  }
  return "WebfreeForm";
}

// Notification rendering lives in src/server/email/templates/notification.ts (four presets); re-exported here
// for existing callers and tests.
export { renderNotification, textField } from "./email/templates/notification";

/**
 * W1-E default sender name when neither the submission nor the form sets one: "<form name> via <app name>". The
 * form name is shortened first so " via <app name>" always fits in the 80 characters senderDisplayName keeps.
 * Pass it through senderDisplayName, which strips what could make it read like an address.
 */
export function defaultSenderName(formName: string | null | undefined, appName: string | null | undefined): string | null {
  const app = (appName ?? "").replace(/\s+/g, " ").trim() || "WebfreeForm";
  const suffix = ` via ${app}`.slice(0, 40);
  const form = (formName ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim();
  if (!form) return null;
  return `${form.slice(0, 80 - suffix.length).trim()}${suffix}`;
}
