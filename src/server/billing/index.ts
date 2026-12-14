import { AppError } from "../app/errors";
import { invalidateOwnerForms } from "../app/forms";
import type { Env } from "../env";
import { readCappedText } from "../parse";
import { quotaKey } from "../quota";
import { CATALOG, PLAN_RANK, type BillingInterval, type PaidPlan } from "./catalog";
import { billingConfig, canBuy, dodo, DodoError, itemForProduct, productFor, type BillingConfig, type DodoSubscription } from "./dodo";
import { verifyWebhookSignature } from "./webhookSignature";
import type { BillingState, SubscriptionView } from "../app/types";

export type { BillingState, SubscriptionView };

/**
 * Paid plans (owner decision 14 Dec 2026): Dodo Payments hosts checkout, card storage, invoices and the customer
 * portal. We keep the latest state of each subscription and derive users.plan from it, which is the one field the
 * rest of the code reads. Webhooks are the source of truth; the dashboard also syncs one subscription right after
 * checkout so the upgrade shows at once even if a webhook is slow.
 */

/** Dodo statuses that keep the paid plan. past_due: a renewal failed and Dodo is still retrying the card. */
const GRANTING = new Set(["active", "past_due"]);

export interface BillingUser {
  id: string;
  email: string;
  name?: string | null;
}

interface SubRow {
  id: string;
  user_id: string;
  customer_id: string;
  product_id: string;
  plan: string;
  interval: string;
  status: string;
  current_period_end: number | null;
  cancel_at_period_end: number;
  event_at: number;
}

const toView = (r: SubRow): SubscriptionView => ({
  id: r.id,
  plan: r.plan as PaidPlan,
  interval: r.interval as BillingInterval,
  status: r.status,
  currentPeriodEnd: r.current_period_end,
  cancelAtPeriodEnd: r.cancel_at_period_end === 1,
});

/** Only ever send the browser to Dodo's own pages. */
const isDodoUrl = (u: string | undefined) => {
  try {
    const url = new URL(u ?? "");
    return url.protocol === "https:" && (url.hostname === "dodopayments.com" || url.hostname.endsWith(".dodopayments.com"));
  } catch {
    return false;
  }
};

function requireConfig(env: Env, userId: string): BillingConfig {
  const cfg = billingConfig(env);
  if (!cfg || !canBuy(cfg, userId)) throw new AppError(409, "Paid plans aren't open yet.");
  return cfg;
}

/** The account's current subscription in this mode: a granting one first, then the newest. */
async function currentSubscription(env: Env, cfg: BillingConfig, userId: string): Promise<SubRow | null> {
  const { results } = await env.DB.prepare(`SELECT * FROM subscriptions WHERE user_id = ?1 AND mode = ?2 ORDER BY updated_at DESC`)
    .bind(userId, cfg.mode)
    .all<SubRow>();
  return results.find((r) => GRANTING.has(r.status)) ?? results[0] ?? null;
}

export async function getBillingState(env: Env, userId: string): Promise<BillingState> {
  const cfg = billingConfig(env);
  const prices = CATALOG.map((c) => ({ plan: c.plan, interval: c.interval, cents: c.cents }));
  if (!cfg) return { available: false, mode: null, prices, subscription: null };
  const sub = await currentSubscription(env, cfg, userId);
  return { available: canBuy(cfg, userId), mode: cfg.mode, prices, subscription: sub ? toView(sub) : null };
}

async function customerId(env: Env, cfg: BillingConfig, userId: string): Promise<string | null> {
  const row = await env.DB.prepare(`SELECT customer_id FROM billing_customers WHERE user_id = ?1 AND mode = ?2`)
    .bind(userId, cfg.mode)
    .first<{ customer_id: string }>();
  return row?.customer_id ?? null;
}

/**
 * Buy a plan. With a paid plan already running, switch it in place (prorated, charged now) instead of opening a
 * second subscription. Returns the Dodo checkout URL, or { changed: true } after a switch.
 */
export async function startCheckout(
  env: Env,
  appOrigin: string,
  user: BillingUser,
  plan: PaidPlan,
  interval: BillingInterval,
): Promise<{ url: string } | { changed: true }> {
  const cfg = requireConfig(env, user.id);
  const productId = productFor(cfg, plan, interval);
  if (!productId) throw new AppError(400, "Pick Pro or Agency, monthly or yearly.", "plan");

  let current = await currentSubscription(env, cfg, user.id);
  const existing = await customerId(env, cfg, user.id);
  if ((!current || !GRANTING.has(current.status)) && existing) {
    // A payment whose webhook hasn't arrived yet: pick it up now so we switch it instead of selling a second plan.
    const q = new URLSearchParams({ customer_id: existing, status: "active", page_size: "10" });
    const live = await dodo<{ items?: DodoSubscription[] }>(cfg, "GET", `/subscriptions?${q}`);
    for (const s of live.items ?? []) await applySubscription(env, cfg, s, Date.now(), user.id);
    current = await currentSubscription(env, cfg, user.id);
  }
  if (current && GRANTING.has(current.status)) {
    if (current.product_id === productId) throw new AppError(409, "You're already on this plan.");
    await dodo(cfg, "POST", `/subscriptions/${encodeURIComponent(current.id)}/change-plan`, {
      product_id: productId,
      quantity: 1,
      proration_billing_mode: "prorated_immediately",
      on_payment_failure: "prevent_change",
    });
    // Moving off a plan that was set to end: the new plan renews.
    if (current.cancel_at_period_end) {
      await dodo(cfg, "PATCH", `/subscriptions/${encodeURIComponent(current.id)}`, { cancel_at_next_billing_date: false });
    }
    await syncSubscription(env, user.id, current.id);
    return { changed: true };
  }

  const session = await dodo<{ checkout_url: string }>(cfg, "POST", "/checkouts", {
    product_cart: [{ product_id: productId, quantity: 1 }],
    customer: existing ? { customer_id: existing } : { email: user.email, ...(user.name ? { name: user.name } : {}) },
    return_url: `${appOrigin}/account/billing?checkout=done`,
    metadata: { user_id: user.id, app: "webfreeform" },
    feature_flags: { allow_customer_editing_email: false },
  });
  if (!isDodoUrl(session.checkout_url)) throw new AppError(409, "The payment page didn't open. Please try again.");
  return { url: session.checkout_url };
}

/** Dodo's customer portal: card, invoices, cancel. */
export async function portalUrl(env: Env, appOrigin: string, userId: string): Promise<string> {
  const cfg = requireConfig(env, userId);
  const cid = await customerId(env, cfg, userId);
  if (!cid) throw new AppError(404, "There are no payments on this account yet.");
  const q = new URLSearchParams({ return_url: `${appOrigin}/account/billing` });
  const res = await dodo<{ link: string }>(cfg, "POST", `/customers/${encodeURIComponent(cid)}/customer-portal/session?${q}`);
  if (!isDodoUrl(res.link)) throw new AppError(409, "The billing portal didn't open. Please try again.");
  return res.link;
}

/** Cancel at the end of the paid period (keepGoing=false), or undo that (keepGoing=true). */
export async function setRenewal(env: Env, userId: string, keepGoing: boolean): Promise<SubscriptionView> {
  const cfg = requireConfig(env, userId);
  const current = await currentSubscription(env, cfg, userId);
  if (!current || !GRANTING.has(current.status)) throw new AppError(404, "There is no paid plan to change.");
  await dodo(cfg, "PATCH", `/subscriptions/${encodeURIComponent(current.id)}`, { cancel_at_next_billing_date: !keepGoing });
  await syncSubscription(env, userId, current.id);
  const fresh = await env.DB.prepare(`SELECT * FROM subscriptions WHERE id = ?1`).bind(current.id).first<SubRow>();
  return toView(fresh!);
}

/**
 * Fetch one subscription from Dodo and apply it, for this account only. Used after checkout (the return URL carries
 * subscription_id) and after changes we make, so the page doesn't wait for the webhook.
 */
export async function syncSubscription(env: Env, userId: string, subscriptionId: string): Promise<SubscriptionView | null> {
  const cfg = billingConfig(env);
  if (!cfg) return null;
  if (!/^sub_[A-Za-z0-9_-]{3,64}$/.test(subscriptionId)) throw new AppError(400, "That subscription id doesn't look right.");
  let sub: DodoSubscription;
  try {
    sub = await dodo<DodoSubscription>(cfg, "GET", `/subscriptions/${encodeURIComponent(subscriptionId)}`);
  } catch (err) {
    if (err instanceof DodoError && err.status === 404) throw new AppError(404, "Subscription not found.");
    throw err;
  }
  const owner = await ownerOf(env, cfg, sub);
  if (owner !== userId) throw new AppError(404, "Subscription not found.");
  await applySubscription(env, cfg, sub, Date.now(), userId);
  const row = await env.DB.prepare(`SELECT * FROM subscriptions WHERE id = ?1`).bind(subscriptionId).first<SubRow>();
  return row ? toView(row) : null;
}

/** Which account a Dodo subscription belongs to: our checkout metadata first, then the known customer. */
async function ownerOf(env: Env, cfg: BillingConfig, sub: DodoSubscription): Promise<string | null> {
  const known = await env.DB.prepare(`SELECT user_id FROM subscriptions WHERE id = ?1 AND mode = ?2`)
    .bind(sub.subscription_id, cfg.mode)
    .first<{ user_id: string }>();
  if (known) return known.user_id;
  const fromMeta = sub.metadata?.app === "webfreeform" ? sub.metadata.user_id : undefined;
  if (fromMeta) {
    const u = await env.DB.prepare(`SELECT id FROM users WHERE id = ?1`).bind(fromMeta).first<{ id: string }>();
    if (u) return u.id;
  }
  const cid = sub.customer?.customer_id;
  if (!cid) return null;
  const c = await env.DB.prepare(`SELECT user_id FROM billing_customers WHERE mode = ?1 AND customer_id = ?2`)
    .bind(cfg.mode, cid)
    .first<{ user_id: string }>();
  return c?.user_id ?? null;
}

/** Store the subscription's state (skipping anything older than what we have) and re-derive the account's plan. */
export async function applySubscription(env: Env, cfg: BillingConfig, sub: DodoSubscription, eventAt: number, knownUser?: string) {
  const userId = knownUser ?? (await ownerOf(env, cfg, sub));
  if (!userId) {
    console.warn("billing: subscription for an unknown account", sub.subscription_id);
    return;
  }
  // Test mode: only listed testers. Anyone can pay a test card, so a test payment must never upgrade anyone else.
  if (!canBuy(cfg, userId)) {
    console.warn("billing: test-mode subscription for an account that isn't a tester", sub.subscription_id);
    return;
  }
  const item = itemForProduct(cfg, sub.product_id);
  if (!item) {
    // Moved to a product we don't sell (by hand in Dodo): it no longer grants a plan.
    console.warn("billing: subscription for a product we don't sell", sub.subscription_id, sub.product_id);
    await env.DB.prepare(`UPDATE subscriptions SET status = 'unknown_product', updated_at = ?2 WHERE id = ?1 AND mode = ?3`)
      .bind(sub.subscription_id, Date.now(), cfg.mode)
      .run();
    await recomputePlan(env, cfg, userId);
    return;
  }
  const now = Date.now();
  const end = sub.next_billing_date ? Date.parse(sub.next_billing_date) : NaN;
  const cid = sub.customer.customer_id;
  await env.DB.batch([
    // A customer id is never moved between accounts: if Dodo reuses one (same email), the first account keeps it.
    env.DB.prepare(`INSERT INTO billing_customers (user_id, mode, customer_id, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING`).bind(
      userId,
      cfg.mode,
      cid,
      now,
    ),
    env.DB.prepare(
      `INSERT INTO subscriptions (id, mode, user_id, customer_id, product_id, plan, interval, status, current_period_end,
                                  cancel_at_period_end, event_at, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)
       ON CONFLICT (id) DO UPDATE SET product_id = excluded.product_id, plan = excluded.plan, interval = excluded.interval,
         status = excluded.status, current_period_end = excluded.current_period_end,
         cancel_at_period_end = excluded.cancel_at_period_end, event_at = excluded.event_at, updated_at = excluded.updated_at
       WHERE excluded.event_at >= subscriptions.event_at`,
    ).bind(
      sub.subscription_id,
      cfg.mode,
      userId,
      cid,
      sub.product_id,
      item.plan,
      item.interval,
      sub.status,
      Number.isFinite(end) ? end : null,
      sub.cancel_at_next_billing_date ? 1 : 0,
      eventAt,
      now,
    ),
  ]);
  if (GRANTING.has(sub.status)) await stopDuplicates(env, cfg, userId, sub.subscription_id);
  await recomputePlan(env, cfg, userId);
}

/**
 * Two paying subscriptions on one account (two tabs, or buying again before the first webhook): keep the newest,
 * stop the others renewing, and log it so the extra payment can be refunded by hand in Dodo.
 */
async function stopDuplicates(env: Env, cfg: BillingConfig, userId: string, keepId: string) {
  const { results } = await env.DB.prepare(
    `SELECT id FROM subscriptions WHERE user_id = ?1 AND mode = ?2 AND id <> ?3 AND status IN ('active', 'past_due') AND cancel_at_period_end = 0`,
  )
    .bind(userId, cfg.mode, keepId)
    .all<{ id: string }>();
  for (const r of results) {
    console.error("billing: duplicate subscription, refund the extra payment in Dodo", { userId, kept: keepId, stopped: r.id });
    try {
      await dodo(cfg, "PATCH", `/subscriptions/${encodeURIComponent(r.id)}`, { cancel_at_next_billing_date: true });
      await env.DB.prepare(`UPDATE subscriptions SET cancel_at_period_end = 1, updated_at = ?2 WHERE id = ?1`).bind(r.id, Date.now()).run();
    } catch (err) {
      console.error("billing: couldn't stop the duplicate subscription", r.id, err instanceof Error ? err.message : String(err));
    }
  }
}

/** users.plan = the best plan among the account's paying subscriptions, else Free. Custom plans set by hand are kept. */
export async function recomputePlan(env: Env, cfg: BillingConfig, userId: string) {
  const { results } = await env.DB.prepare(`SELECT plan, status FROM subscriptions WHERE user_id = ?1 AND mode = ?2`)
    .bind(userId, cfg.mode)
    .all<{ plan: string; status: string }>();
  const best = results.filter((r) => GRANTING.has(r.status)).sort((a, b) => (PLAN_RANK[b.plan] ?? 0) - (PLAN_RANK[a.plan] ?? 0))[0]?.plan ?? "free";
  const res = await env.DB.prepare(
    `UPDATE users SET plan = ?2, updated_at = ?3 WHERE id = ?1 AND COALESCE(plan, 'free') IN ('free', 'pro', 'agency') AND COALESCE(plan, 'free') <> ?2`,
  )
    .bind(userId, best, new Date().toISOString())
    .run();
  if (res.meta.changes) {
    // New limits apply at once: drop the over-quota flag and the cached form settings.
    await env.CACHE.delete(quotaKey(userId));
    await invalidateOwnerForms(env, userId);
  }
}

/** Account deletion: stop renewals. The paid period runs out; nothing more is charged. Best effort. */
export async function stopRenewalsForDeletion(env: Env, userId: string) {
  const cfg = billingConfig(env);
  if (!cfg) return;
  const { results } = await env.DB.prepare(`SELECT id, status, cancel_at_period_end FROM subscriptions WHERE user_id = ?1 AND mode = ?2`)
    .bind(userId, cfg.mode)
    .all<{ id: string; status: string; cancel_at_period_end: number }>();
  for (const s of results) {
    if (!GRANTING.has(s.status) || s.cancel_at_period_end) continue;
    try {
      await dodo(cfg, "PATCH", `/subscriptions/${encodeURIComponent(s.id)}`, { cancel_at_next_billing_date: true });
      await env.DB.prepare(`UPDATE subscriptions SET cancel_at_period_end = 1, updated_at = ?2 WHERE id = ?1`).bind(s.id, Date.now()).run();
    } catch (err) {
      console.error("billing: couldn't stop renewal on account deletion", s.id, err instanceof Error ? err.message : String(err));
    }
  }
}

// ------------------------------------------------------------------------------------------------ webhook

const MAX_BODY = 256 * 1024;

/** POST /hooks/dodo. 401 for a bad signature, 500 to make Dodo retry, 200 for everything handled or ignored. */
export async function handleDodoWebhook(env: Env, req: Request): Promise<Response> {
  const cfg = billingConfig(env);
  if (!cfg) return Response.json({ ok: false }, { status: 404 });
  const body = await readCappedText(req, MAX_BODY);
  if (body === null) return Response.json({ ok: false }, { status: 413 });
  const id = req.headers.get("webhook-id");
  const problem = await verifyWebhookSignature(
    cfg.webhookSecret,
    { id, timestamp: req.headers.get("webhook-timestamp"), signature: req.headers.get("webhook-signature") },
    body,
  );
  if (problem) return new Response(null, { status: 401 });

  const seen = await env.DB.prepare(`SELECT 1 FROM billing_events WHERE id = ?1`).bind(id).first();
  if (seen) return Response.json({ ok: true, duplicate: true });

  let event: { type?: string; timestamp?: string; data?: Record<string, unknown> };
  try {
    event = JSON.parse(body);
  } catch {
    return Response.json({ ok: false, error: "bad json" }, { status: 400 });
  }
  const type = String(event.type ?? "");

  if (type.startsWith("subscription.") && event.data && typeof event.data.subscription_id === "string") {
    // Apply Dodo's current state rather than the event's copy, so late or out-of-order deliveries can't undo a
    // newer change (a failed fetch answers 500 and Dodo retries).
    const id = String(event.data.subscription_id);
    if (!/^sub_[A-Za-z0-9_-]{3,64}$/.test(id)) return Response.json({ ok: true });
    const fresh = await dodo<DodoSubscription>(cfg, "GET", `/subscriptions/${encodeURIComponent(id)}`);
    // Stamped with our fetch time, like a sync: every write is Dodo's state at that moment, and the newest fetch wins.
    await applySubscription(env, cfg, fresh, Date.now());
  }
  // payment.*, refund.*, dispute.*: subscription.* events carry the state that matters; nothing else to do here.
  await env.DB.prepare(`INSERT OR IGNORE INTO billing_events (id, type, received_at) VALUES (?1, ?2, ?3)`).bind(id, type.slice(0, 64), Date.now()).run();
  return Response.json({ ok: true });
}
