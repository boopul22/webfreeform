import type { Env } from "../env";
import { CATALOG, type BillingInterval, type CatalogItem, type PaidPlan } from "./catalog";

/**
 * Minimal Dodo Payments REST client (plain fetch, no SDK). Reference: docs.dodopayments.com, read 14 Dec 2026.
 * Test keys only work on test.dodopayments.com and live keys only on live.dodopayments.com.
 */

export type DodoMode = "test" | "live";

export interface BillingConfig {
  mode: DodoMode;
  apiKey: string;
  webhookSecret: string;
  /** Catalog key -> Dodo product id. */
  products: Record<string, string>;
  testers: Set<string>;
}

/** null = billing is not set up on this server (every paid plan shows "Coming soon"). */
export function billingConfig(env: Env): BillingConfig | null {
  const mode = env.DODO_MODE === "live" ? "live" : env.DODO_MODE === "test" ? "test" : null;
  if (!mode || !env.DODO_API_KEY || !env.DODO_WEBHOOK_SECRET || !env.DODO_PRODUCTS) return null;
  let products: Record<string, string>;
  try {
    products = JSON.parse(env.DODO_PRODUCTS) as Record<string, string>;
  } catch {
    return null;
  }
  if (!CATALOG.every((c) => typeof products[c.key] === "string" && products[c.key].startsWith("pdt_"))) return null;
  const testers = new Set((env.BILLING_TESTERS ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  return { mode, apiKey: env.DODO_API_KEY, webhookSecret: env.DODO_WEBHOOK_SECRET, products, testers };
}

/** Live mode: anyone. Test mode: only the listed testers, so a real visitor can't get a paid plan with a test card. */
export const canBuy = (cfg: BillingConfig, userId: string) => cfg.mode === "live" || cfg.testers.has(userId);

export function productFor(cfg: BillingConfig, plan: PaidPlan, interval: BillingInterval): string | null {
  return cfg.products[`${plan}_${interval}`] ?? null;
}

export function itemForProduct(cfg: BillingConfig, productId: string): CatalogItem | null {
  const key = Object.keys(cfg.products).find((k) => cfg.products[k] === productId);
  return CATALOG.find((c) => c.key === key) ?? null;
}

export class DodoError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const base = (mode: DodoMode) => (mode === "live" ? "https://live.dodopayments.com" : "https://test.dodopayments.com");

export async function dodo<T>(cfg: Pick<BillingConfig, "mode" | "apiKey">, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base(cfg.mode)}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 300);
    try {
      const j = JSON.parse(text) as { message?: string; error?: string; code?: string };
      msg = j.message ?? j.error ?? j.code ?? msg;
    } catch {
      /* keep the raw text */
    }
    throw new DodoError(res.status, `Dodo ${method} ${path.split("?")[0]} failed (${res.status}): ${msg}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

/** The subscription fields we use (GET /subscriptions/{id} and subscription.* webhook data). */
export interface DodoSubscription {
  subscription_id: string;
  status: string;
  product_id: string;
  customer: { customer_id: string; email?: string; name?: string };
  metadata?: Record<string, string> | null;
  next_billing_date?: string | null;
  cancel_at_next_billing_date?: boolean | null;
}
