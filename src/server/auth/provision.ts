import type { Env } from "../env";
import { newId } from "../ids";
import { sendEmail } from "../mailer";
import { welcomeEmail } from "../email/templates/welcome";

/**
 * Runs when a user's email becomes verified (magic link used, or Google said email_verified=true).
 * Idempotent: the account email becomes a VERIFIED recipient (it was just proven), and the first form is
 * created once, linked to it. Any other address still needs the /r/<token> confirmation email.
 */
/** Returns the first form when this call created it (exactly once per owner), otherwise null. */
export async function provisionVerifiedOwner(
  env: Env,
  userId: string,
  email: string,
): Promise<{ id: string; access_key: string } | null> {
  const now = Date.now();
  const addr = email.trim().toLowerCase();
  await env.DB.prepare(
    `INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES (?1, ?2, ?3, ?4, ?4)
     ON CONFLICT(owner_id, email) DO UPDATE SET verified_at = COALESCE(verified_at, excluded.verified_at)
       WHERE unsubscribed_at IS NULL`,
  )
    .bind(newId("adr"), userId, addr, now)
    .run();
  const adr = await env.DB.prepare(`SELECT id FROM recipient_addresses WHERE owner_id = ?1 AND email = ?2`)
    .bind(userId, addr)
    .first<{ id: string }>();

  // First form, only if the owner has never had one (single statement, so a double hook can't make two).
  const form = await env.DB.prepare(
    `INSERT INTO forms (id, owner_id, access_key, name, created_at, updated_at)
     SELECT ?1, ?2, ?3, 'My first form', ?4, ?4
      WHERE NOT EXISTS (SELECT 1 FROM forms WHERE owner_id = ?2)
     RETURNING id, access_key`,
  )
    .bind(newId("frm"), userId, crypto.randomUUID(), now)
    .first<{ id: string; access_key: string }>();
  if (form && adr) {
    await env.DB.prepare(`INSERT OR IGNORE INTO form_recipients (form_id, address_id, created_at) VALUES (?1, ?2, ?3)`)
      .bind(form.id, adr.id, now)
      .run();
    await env.CACHE.delete(`key:${form.access_key}`);
  }
  return form ?? null;
}

/**
 * Welcome email for a brand-new owner, sent only when provisionVerifiedOwner just created the first form, so it goes
 * out once. A failure is logged and never blocks sign-in.
 */
export async function sendWelcome(
  env: Env,
  to: string,
  form: { id: string; access_key: string },
  origins: { app: string; site: string | null },
): Promise<void> {
  try {
    const submitUrl = env.API_HOST ? `https://${env.API_HOST}/submit` : `${origins.app}/submit`;
    const mail = welcomeEmail({
      appName: env.APP_NAME,
      accessKey: form.access_key,
      submitUrl,
      formUrl: `${origins.app}/forms/${form.id}/setup`,
      docsUrl: origins.site ? `${origins.site}/docs` : null,
    });
    const res = await sendEmail(env, { from: { email: env.MAIL_FROM, name: env.APP_NAME }, to, ...mail });
    if (!res.ok) console.error("Welcome email failed", res.error);
  } catch (e) {
    console.error("Welcome email failed", e instanceof Error ? e.message : "unknown error");
  }
}
