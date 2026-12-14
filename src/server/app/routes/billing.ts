import { Hono, type Context } from "hono";
import { z } from "zod";
import { appOrigin } from "../../auth/urls";
import { getBillingState, portalUrl, setRenewal, startCheckout, syncSubscription } from "../../billing";
import { AppError } from "../errors";
import { owner, v, type AppEnv } from "../http";

/**
 * Dashboard billing (Dodo Payments). Only the account owner, in their own workspace, sees or changes billing.
 *   GET  /api/app/billing                 -> BillingState
 *   POST /api/app/billing/checkout        { plan, interval } -> { url } (Dodo checkout) | { changed: true } (switched in place)
 *   POST /api/app/billing/portal          -> { url } (Dodo customer portal)
 *   POST /api/app/billing/renewal         { keepGoing } -> { subscription }   cancel at period end, or undo it
 *   POST /api/app/billing/sync            { subscriptionId } -> { subscription } after returning from checkout
 */
const ownerOnly = (c: Context<AppEnv>) => {
  const acting = owner(c);
  if (acting.id !== c.get("session").user.id) throw new AppError(403, "Only the workspace owner can manage billing.");
  return acting;
};

export const billingRoutes = new Hono<AppEnv>()
  .get("/api/app/billing", async (c) => {
    const o = ownerOnly(c);
    return c.json({ ok: true as const, ...(await getBillingState(c.env, o.id)) });
  })
  .post("/api/app/billing/checkout", v("json", z.object({ plan: z.enum(["pro", "agency"]), interval: z.enum(["month", "year"]) })), async (c) => {
    const o = ownerOnly(c);
    const { plan, interval } = c.req.valid("json");
    const res = await startCheckout(c.env, appOrigin(c.env, c.req.raw), { id: o.id, email: o.email, name: o.name }, plan, interval);
    return c.json({ ok: true as const, ...res });
  })
  .post("/api/app/billing/portal", async (c) => {
    const o = ownerOnly(c);
    return c.json({ ok: true as const, url: await portalUrl(c.env, appOrigin(c.env, c.req.raw), o.id) });
  })
  .post("/api/app/billing/renewal", v("json", z.object({ keepGoing: z.boolean() })), async (c) => {
    const o = ownerOnly(c);
    return c.json({ ok: true as const, subscription: await setRenewal(c.env, o.id, c.req.valid("json").keepGoing) });
  })
  .post("/api/app/billing/sync", v("json", z.object({ subscriptionId: z.string().max(80) })), async (c) => {
    const o = ownerOnly(c);
    return c.json({ ok: true as const, subscription: await syncSubscription(c.env, o.id, c.req.valid("json").subscriptionId) });
  });
