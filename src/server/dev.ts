import type { Env } from "./env";

/** Local-only demo data so the dev site works end to end without login (login arrives in M1-C4). */
export const DEMO_ACCESS_KEY = "00000000-0000-4000-8000-00000000d3e0";
export const DEMO_RECIPIENT = "owner@example.test";

export async function seedDemo(env: Env) {
  const now = Date.now();
  // users is Better Auth's table: dates are ISO text, email_verified is 0/1.
  const iso = new Date(now).toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO users (id, email, name, email_verified, plan, role, status, created_at, updated_at)
       VALUES ('usr_demo', ?1, 'Demo Owner', 1, 'free', 'user', 'active', ?2, ?2)`,
    ).bind(DEMO_RECIPIENT, iso),
    env.DB.prepare(
      `INSERT OR IGNORE INTO forms (id, owner_id, access_key, name, created_at, updated_at)
       VALUES ('frm_demo', 'usr_demo', ?1, 'Demo contact form', ?2, ?2)`,
    ).bind(DEMO_ACCESS_KEY, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO recipient_addresses (id, owner_id, email, verified_at, created_at)
       VALUES ('adr_demo', 'usr_demo', ?1, ?2, ?2)`,
    ).bind(DEMO_RECIPIENT, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO form_recipients (form_id, address_id, created_at) VALUES ('frm_demo', 'adr_demo', ?1)`,
    ).bind(now),
  ]);
}

export async function devSnapshot(env: Env) {
  const submissions = await env.DB.prepare(
    `SELECT id, created_at, is_spam, spam_reason, email, subject, fields FROM submissions
      WHERE form_id = 'frm_demo' ORDER BY id DESC LIMIT 20`,
  ).all();
  const outbox = await env.DB.prepare(
    `SELECT id, to_email, from_header, reply_to, subject, text_body, created_at FROM dev_outbox ORDER BY id DESC LIMIT 20`,
  ).all();
  return { submissions: submissions.results, outbox: outbox.results };
}
