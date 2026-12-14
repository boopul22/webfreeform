import { toProvider, type FormCaptcha } from "./captcha";
import type { Env } from "./env";
import type { SpamLevel } from "./app/features";
import { parseAllowedDomains } from "./origin";

/** What /submit needs to know about a form. Cached in KV under key:<access_key>. */
export interface CachedForm {
  /** Bump when the shape changes: older entries are ignored and reloaded from D1. */
  v: 3;
  formId: string;
  ownerId: string;
  name: string;
  status: "active" | "paused" | "blocked";
  redirectUrl: string | null;
  defaultSubject: string | null;
  fromName: string | null;
  honeypot: boolean;
  spamFilter: boolean;
  /** Host patterns from forms.allowed_domains. null = any origin. */
  allowedDomains: string[] | null;
  /** Accept posts with no Origin/Referer even when allowedDomains is set. */
  allowServerSide: boolean;
  captcha: FormCaptcha;
  spamLevel: SpamLevel;
  /** Capture the raw IP into the submission (forms.show_visitor_ip). */
  showVisitorIp: boolean;
  /** Pass `ccemail` / `webhook` through to the consumer (it re-validates both). */
  allowCcField: boolean;
  allowWebhookField: boolean;
  /** Accept file fields (forms.uploads_enabled; plan and R2 availability are checked by the uploads module). */
  uploadsEnabled: boolean;
  /** Verified, subscribed, unsuppressed addresses only. The consumer re-checks before sending. */
  recipients: { addressId: string; email: string }[];
}

const CACHE_TTL_SECONDS = 60;
const NEGATIVE_TTL_SECONDS = 60;

export async function loadForm(env: Env, accessKey: string): Promise<CachedForm | null> {
  const cached = await env.CACHE.get<CachedForm | 0>(`key:${accessKey}`, "json");
  if (cached === 0) return null; // negative cache
  if (cached && cached.v === 3) return cached;

  const row = await env.DB.prepare(
    `SELECT f.id, f.owner_id, f.name, f.status, f.redirect_url, f.default_subject, f.from_name,
            f.honeypot_enabled, f.spam_filter_enabled, f.allowed_domains, f.allow_server_side,
            f.captcha_provider, f.captcha_secret_enc, f.recaptcha_min_score, f.spam_level, f.show_visitor_ip,
            f.allow_cc_field, f.allow_webhook_field, f.uploads_enabled, u.status AS owner_status
       FROM forms f JOIN users u ON u.id = f.owner_id
      WHERE f.access_key = ?1 AND f.deleted_at IS NULL AND u.deleted_at IS NULL`,
  )
    .bind(accessKey)
    .first<Record<string, unknown>>();

  if (!row) {
    await env.CACHE.put(`key:${accessKey}`, "0", { expirationTtl: NEGATIVE_TTL_SECONDS });
    return null;
  }

  const recipients = await deliverableRecipients(env, String(row.id));
  const form: CachedForm = {
    v: 3,
    formId: String(row.id),
    ownerId: String(row.owner_id),
    name: String(row.name),
    status: row.owner_status === "blocked" ? "blocked" : (row.status as CachedForm["status"]),
    redirectUrl: (row.redirect_url as string) ?? null,
    defaultSubject: (row.default_subject as string) ?? null,
    fromName: (row.from_name as string) ?? null,
    honeypot: row.honeypot_enabled === 1,
    spamFilter: row.spam_filter_enabled === 1,
    allowedDomains: parseAllowedDomains(row.allowed_domains),
    allowServerSide: row.allow_server_side === 1,
    captcha: {
      provider: toProvider(row.captcha_provider),
      secretEnc: (row.captcha_secret_enc as string | null) ?? null,
      minScore: typeof row.recaptcha_min_score === "number" ? row.recaptcha_min_score : 0.5,
    },
    spamLevel: row.spam_level === "strict" ? "strict" : "basic",
    showVisitorIp: row.show_visitor_ip === 1,
    allowCcField: row.allow_cc_field === 1,
    allowWebhookField: row.allow_webhook_field === 1,
    uploadsEnabled: row.uploads_enabled === 1,
    recipients,
  };
  await env.CACHE.put(`key:${accessKey}`, JSON.stringify(form), { expirationTtl: CACHE_TTL_SECONDS });
  return form;
}

/** The single source of truth for "may this address receive this form's notifications?". */
export async function deliverableRecipients(env: Env, formId: string, addressId?: string) {
  const { results } = await env.DB.prepare(
    `SELECT a.id AS address_id, a.email
       FROM form_recipients fr
       JOIN recipient_addresses a ON a.id = fr.address_id
      WHERE fr.form_id = ?1
        AND (?2 IS NULL OR a.id = ?2)
        AND fr.unsubscribed_at IS NULL
        AND a.verified_at IS NOT NULL
        AND a.unsubscribed_at IS NULL AND a.bounced_at IS NULL AND a.complained_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM suppressions s WHERE s.email = a.email
                          AND (s.expires_at IS NULL OR s.expires_at > ?3))`,
  )
    .bind(formId, addressId ?? null, Date.now())
    .all<{ address_id: string; email: string }>();
  return results.map((r) => ({ addressId: r.address_id, email: r.email }));
}
