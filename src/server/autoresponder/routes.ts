import { Hono, type Context } from "hono";
import type { Env } from "../env";
import { escHtml, htmlResponse, simplePage } from "../htmlPage";
import { maskEmail, verifyAutoresponderBlockToken } from "../unsubscribe";
import { blockAutoresponderAddress } from "./index";

/**
 * Public "Not you? Block these emails" link from autoresponses (WP1). Mounted in src/worker.ts.
 *   GET  /ar/:token  confirm page, changes nothing (link scanners only GET)
 *   POST /ar/:token  add the address to the global suppression list and switch the form's autoresponder off.
 *                    Also what mail clients send for List-Unsubscribe-Post (RFC 8058). Idempotent.
 * The token is sealed with SECRET_KEY (src/server/unsubscribe.ts, autoresponderBlockToken) and never expires.
 */
export const autoresponderPublicRoutes = new Hono<{ Bindings: Env }>();

type C = Context<{ Bindings: Env }>;

const page = (env: Env, heading: string, bodyHtml: string, status = 200) =>
  htmlResponse(simplePage({ title: `${heading} · ${env.APP_NAME}`, heading, bodyHtml, appName: env.APP_NAME }), status);

const invalid = (env: Env) =>
  page(env, "This link is not valid", `<p>The link is incomplete or has been changed. Use the link from the email you received.</p>`, 404);

async function isSuppressed(env: Env, email: string) {
  return Boolean(
    await env.DB.prepare(`SELECT 1 AS x FROM suppressions WHERE email = ?1 AND (expires_at IS NULL OR expires_at > ?2)`)
      .bind(email, Date.now())
      .first(),
  );
}

autoresponderPublicRoutes.get("/ar/:token", async (c: C) => {
  const t = await verifyAutoresponderBlockToken(c.env, c.req.param("token"));
  if (!t) return invalid(c.env);
  const who = escHtml(maskEmail(t.email));
  if (await isSuppressed(c.env, t.email)) {
    return page(c.env, "This address is already blocked", `<p>${who} no longer gets automatic replies from forms on ${escHtml(c.env.APP_NAME)}.</p>`);
  }
  return page(
    c.env,
    "Block these emails?",
    `<p>Someone typed ${who} into a form that sends an automatic reply. If that wasn't you, block the address and it won't get automatic replies from any form on ${escHtml(c.env.APP_NAME)} again.</p>` +
      `<form method="post"><input type="hidden" name="List-Unsubscribe" value="One-Click"><button type="submit">Block these emails</button></form>` +
      `<p class="muted" style="margin-top:1rem">Did you fill in the form yourself? Close this page and nothing changes.</p>`,
  );
});

autoresponderPublicRoutes.post("/ar/:token", async (c: C) => {
  const t = await verifyAutoresponderBlockToken(c.env, c.req.param("token"));
  if (!t) return invalid(c.env);
  await blockAutoresponderAddress(c.env, t.formId, t.email);
  return page(
    c.env,
    "Address blocked",
    `<p>${escHtml(maskEmail(t.email))} won't get automatic replies from forms on ${escHtml(c.env.APP_NAME)} again. We have let the form's owner know.</p>`,
  );
});
