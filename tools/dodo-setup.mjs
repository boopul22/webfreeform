#!/usr/bin/env node
/**
 * Set up Dodo Payments for WebfreeForm, idempotently, in test or live mode:
 *   1. the four subscription products from src/server/billing/catalog.ts (found again by metadata, price kept in step)
 *   2. the webhook endpoint https://<API_HOST>/hooks/dodo for subscription events, and its signing secret
 *   3. with --push: the Worker secrets DODO_API_KEY, DODO_WEBHOOK_SECRET, DODO_MODE, DODO_PRODUCTS (+ BILLING_TESTERS)
 *
 * Usage (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and, for live, WFF_D1_ID loaded in the environment for --push):
 *   node tools/dodo-setup.mjs --mode test [--testers usr_a,usr_b] [--push]
 *   node tools/dodo-setup.mjs --mode live --push
 * Keys come from dodo.secrets.env (DODO_TEST_API_KEY / DODO_LIVE_API_KEY). Secret values are never printed.
 */
import { readFileSync } from "node:fs";
import { CATALOG } from "../src/server/billing/catalog.ts";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : true;
};
const mode = flag("mode");
if (mode !== "test" && mode !== "live") throw new Error("Pass --mode test or --mode live");
const push = flag("push") === true;
const testers = typeof flag("testers") === "string" ? flag("testers") : "";
const apiHost = typeof flag("api-host") === "string" ? flag("api-host") : "api.webfreeform.com";
const worker = typeof flag("worker") === "string" ? flag("worker") : "webfreeform";

const env = Object.fromEntries(
  readFileSync(new URL("../dodo.secrets.env", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const apiKey = env[mode === "test" ? "DODO_TEST_API_KEY" : "DODO_LIVE_API_KEY"];
if (!apiKey) throw new Error(`No ${mode} key in dodo.secrets.env`);
const base = mode === "test" ? "https://test.dodopayments.com" : "https://live.dodopayments.com";

async function dodo(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

// ---------------------------------------------------------------------------------------------------- products
const all = [];
for (let page = 0; page < 20; page++) {
  const r = await dodo("GET", `/products?page_size=100&page_number=${page}`);
  all.push(...(r.items ?? []));
  if ((r.items ?? []).length < 100) break;
}
const productIds = {};
for (const item of CATALOG) {
  const price = {
    type: "recurring_price",
    price: item.cents,
    currency: "USD",
    purchasing_power_parity: false,
    tax_inclusive: false,
    payment_frequency_interval: item.interval === "year" ? "Year" : "Month",
    payment_frequency_count: 1,
    // The subscription's whole life: 20 years = renews until cancelled (Dodo's maximum).
    subscription_period_interval: "Year",
    subscription_period_count: 20,
    trial_period_days: 0,
  };
  const found = all.find((p) => p.metadata?.app === "webfreeform" && p.metadata?.key === item.key);
  if (found) {
    productIds[item.key] = found.product_id;
    if (found.price !== item.cents || found.name !== item.name) {
      await dodo("PATCH", `/products/${found.product_id}`, { name: item.name, description: item.description, price });
      console.log(`updated  ${item.key}  ${found.product_id}`);
    } else console.log(`exists   ${item.key}  ${found.product_id}`);
    continue;
  }
  const created = await dodo("POST", "/products", {
    name: item.name,
    description: item.description,
    tax_category: "saas",
    price,
    metadata: { app: "webfreeform", key: item.key, plan: item.plan, interval: item.interval },
  });
  productIds[item.key] = created.product_id;
  console.log(`created  ${item.key}  ${created.product_id}`);
}

// ---------------------------------------------------------------------------------------------------- webhook
const url = `https://${apiHost}/hooks/dodo`;
const events = [
  "subscription.active",
  "subscription.updated",
  "subscription.renewed",
  "subscription.plan_changed",
  "subscription.past_due",
  "subscription.on_hold",
  "subscription.paused",
  "subscription.unpaused",
  "subscription.cancelled",
  "subscription.failed",
  "subscription.expired",
];
const hooks = (await dodo("GET", "/webhooks?limit=100")).data ?? [];
let hook = hooks.find((h) => h.url === url);
if (!hook) {
  hook = await dodo("POST", "/webhooks", { url, description: "WebfreeForm paid plans (tools/dodo-setup.mjs)", filter_types: events });
  console.log(`created  webhook ${hook.id} -> ${url}`);
} else {
  await dodo("PATCH", `/webhooks/${hook.id}`, { filter_types: events, disabled: false });
  console.log(`exists   webhook ${hook.id} -> ${url}`);
}
const { secret } = await dodo("GET", `/webhooks/${hook.id}/secret`);
if (!secret?.startsWith("whsec_")) throw new Error("Webhook secret has an unexpected format");

// ---------------------------------------------------------------------------------------------------- Worker secrets
const secrets = {
  DODO_API_KEY: apiKey,
  DODO_WEBHOOK_SECRET: secret,
  DODO_MODE: mode,
  DODO_PRODUCTS: JSON.stringify(productIds),
  BILLING_TESTERS: mode === "test" ? testers : "",
};
if (!push) {
  console.log(`\nDry run: pass --push to store ${Object.keys(secrets).join(", ")} on Worker "${worker}".`);
  process.exit(0);
}
// Cloudflare API, so no secret value ever appears in a command line (`ps`) or in output.
const cfToken = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!cfToken || !account) throw new Error("Load CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID first");
async function cf(method, path, body) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
    method,
    headers: { Authorization: `Bearer ${cfToken}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok && !(method === "DELETE" && res.status === 404)) throw new Error(`Cloudflare ${method} ${path.split("/secrets")[0]} -> ${res.status} ${JSON.stringify(j.errors ?? "").slice(0, 200)}`);
  return j;
}
for (const [name, value] of Object.entries(secrets)) {
  if (!value) {
    await cf("DELETE", `/workers/scripts/${worker}/secrets/${name}`);
    console.log(`removed  ${name}`);
    continue;
  }
  await cf("PUT", `/workers/scripts/${worker}/secrets`, { name, text: value, type: "secret_text" });
  console.log(`stored   ${name}`);
}

// Going live: plans bought with a test card end here. Live subscriptions set plans again from their webhooks.
if (mode === "live") {
  const db = process.env.WFF_D1_ID;
  if (!db) throw new Error("Load .deploy.env (WFF_D1_ID) to reset test-mode plans");
  const r = await cf("POST", `/d1/database/${db}/query`, {
    sql: `UPDATE users SET plan = 'free' WHERE COALESCE(plan, 'free') IN ('pro', 'agency')
            AND id IN (SELECT user_id FROM subscriptions WHERE mode = 'test')
            AND id NOT IN (SELECT user_id FROM subscriptions WHERE mode = 'live' AND status IN ('active', 'past_due'))`,
  });
  console.log(`reset    ${r.result?.[0]?.meta?.changes ?? 0} test-mode plan(s) to Free`);
}
console.log(`\nDone: billing is in ${mode} mode on ${worker}.`);
