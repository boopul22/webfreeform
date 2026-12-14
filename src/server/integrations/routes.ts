import { Hono } from "hono";
import { getSession } from "../auth/session";
import type { Env } from "../env";
import { googleSheetsAvailable, telegramAvailable } from "./availability";
import { completeGoogleConnect } from "./google-oauth";
import { dashboardOrigin } from "./notice";
import { timingSafeEqualStr } from "./store";
import { handleTelegramUpdate } from "./telegram";

import { handleDodoWebhook } from "../billing";
/**
 * Public integration callbacks. OWNER: WP3. Mounted in src/worker.ts.
 *   POST /hooks/telegram        Telegram bot webhook (checks X-Telegram-Bot-Api-Secret-Token with timingSafeEqual;
 *                               404 when Telegram is not available)
 *   GET  /oauth/google/callback Google OAuth redirect (state from link_codes, bound to the user; PKCE)
 *
 * There is deliberately no route that calls Telegram's setWebhook: the owner runs it once by hand
 * (docs/runbooks/deploy.md), so nothing on the web can repoint the bot.
 */
export const integrationPublicRoutes = new Hono<{ Bindings: Env }>();

const UPDATE_MAX_BYTES = 64 * 1024;

// Dodo Payments webhook (Standard Webhooks signature; src/server/billing). 404 when billing isn't set up.
integrationPublicRoutes.post("/hooks/dodo", (c) => handleDodoWebhook(c.env, c.req.raw));

integrationPublicRoutes.post("/hooks/telegram", async (c) => {
  if (!telegramAvailable(c.env)) return c.json({ ok: false }, 404);
  const given = c.req.header("x-telegram-bot-api-secret-token") ?? "";
  if (!timingSafeEqualStr(given, c.env.TELEGRAM_WEBHOOK_SECRET ?? "")) return c.json({ ok: false }, 401);
  const text = await c.req.text();
  if (text.length > UPDATE_MAX_BYTES) return c.json({ ok: true });
  let update: unknown;
  try {
    update = JSON.parse(text);
  } catch {
    return c.json({ ok: true });
  }
  try {
    await handleTelegramUpdate(c.env, (update ?? {}) as Parameters<typeof handleTelegramUpdate>[1]);
  } catch (err) {
    // Answer 200 anyway: Telegram would retry the same update forever.
    console.error("telegram update failed", err instanceof Error ? err.name : "error");
  }
  return c.json({ ok: true });
});

integrationPublicRoutes.get("/oauth/google/callback", async (c) => {
  const url = new URL(c.req.url);
  const back = (formId: string | null, params: Record<string, string>) => {
    const origin = dashboardOrigin(c.env, url.origin) ?? url.origin;
    const path = formId ? `/forms/${encodeURIComponent(formId)}/integrations` : "/forms";
    const res = c.redirect(`${origin}${path}?${new URLSearchParams(params)}`, 303);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  };
  if (!googleSheetsAvailable(c.env)) return back(null, { google: "unavailable" });
  const session = await getSession(c.req.raw, c.env).catch(() => null);
  const result = await completeGoogleConnect(c.env, {
    state: url.searchParams.get("state"),
    code: url.searchParams.get("code"),
    error: url.searchParams.get("error"),
    sessionUserId: session?.user.id ?? null,
  });
  if (result.ok) return back(result.formId, { google: "connected", integration: result.integrationId });
  return back(result.formId, { google: result.reason });
});

