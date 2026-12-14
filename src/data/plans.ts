/**
 * Plans: the single source for the pricing page, plan badges in docs and the dashboard.
 * Submission, recipient and retention limits mirror the D1 `plans` table (migrations/0001_init.sql, updated by
 * migrations/0020_plan_limits_2x.sql); feature limits mirror src/server/app/features.ts.
 *
 * Owner decision 2026-12-14: no "early access" phase. Free has every feature with fair limits; Pro and Agency
 * raise the limits.
 *
 * Prices (owner decision 14 Dec 2026): Web3Forms' list prices with at least double the limits. Pro $15 a month or
 * $149 a year, Agency $39 a month or $399 a year (src/server/billing/catalog.ts). Until payments are switched on,
 * paid plans keep availability "coming-soon": the price shows, the button asks to be told, never to buy.
 */

import { SITE } from "./site";

export type PlanId = "free" | "pro" | "agency" | "selfhost";

export interface PlanPrice {
  /** Price per month in `currency`, billed monthly. null = not decided yet. */
  monthly: number | null;
  /** Price for a whole year in `currency`, billed yearly. null = not decided yet. */
  yearly: number | null;
  currency: "USD";
}

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  price: PlanPrice;
  /** Short note under the price, e.g. "Free forever". */
  priceNote?: string;
  /** null = unlimited. */
  submissionsPerMonth: number | null;
  /** null = unlimited. */
  recipientsPerForm: number | null;
  /** null = unlimited. */
  forms: number | null;
  /** Default retention period in days (submissions are deleted after it). null = you decide. */
  historyDays: number | null;
  highlights: string[];
  /** Short label beside the plan name (featured plan: lime pill; others: quiet grey text). */
  badge?: string;
  /** href may start with "app:" for dashboard links; resolve with resolveHref() from site.ts. */
  cta: { label: string; href: string };
  /** The highlighted plan on /pricing (Free). */
  featured?: boolean;
  /** "available": you can sign up today. "coming-soon": limits set, not open yet. */
  availability: "available" | "coming-soon";
}

export const plans: Plan[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Every feature, with fair limits. For personal sites, portfolios and small businesses.",
    price: { monthly: 0, yearly: 0, currency: "USD" },
    priceNote: "Free forever, no card",
    submissionsPerMonth: 500,
    recipientsPerForm: 2,
    forms: null,
    historyDays: 30,
    highlights: [
      "500 submissions a month, unlimited forms",
      "2 verified recipients per form",
      "Turnstile, hCaptcha, reCAPTCHA v3 and an AI spam check",
      "Webhooks, Slack, Discord and more, up to 5 per form",
      "File uploads, 1 GB a month",
      "Autoresponder, routing rules and a daily digest",
      "REST API and MCP server, 3 keys",
      "A team of 3, kept 30 days",
    ],
    cta: { label: "Get a free access key", href: "app:/login?signup=1" },
    featured: true,
    badge: "Open now",
    availability: "available",
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Everything in Free, with room for busy sites and growing businesses.",
    price: { monthly: 15, yearly: 149, currency: "USD" },
    priceNote: "Or $149 a year. Payments open soon.",
    submissionsPerMonth: 20_000,
    recipientsPerForm: 5,
    forms: null,
    historyDays: 365,
    highlights: [
      "20,000 submissions a month",
      "5 verified recipients per form",
      "Kept 1 year, or forever if you choose",
      "10 GB of uploads a month",
      "5,000 AI spam checks a day",
      "10 API keys and a team of 5",
    ],
    cta: { label: "Tell me when it opens", href: "/contact?topic=pro" },
    badge: "Coming soon",
    availability: "coming-soon",
  },
  {
    id: "agency",
    name: "Agency",
    tagline: "Everything in Pro, for studios running forms for many clients.",
    price: { monthly: 39, yearly: 399, currency: "USD" },
    priceNote: "Or $399 a year. Payments open soon.",
    submissionsPerMonth: 50_000,
    recipientsPerForm: 20,
    forms: null,
    historyDays: 365,
    highlights: [
      "50,000 submissions a month",
      "20 verified recipients per form",
      "20 GB of uploads a month",
      "20,000 AI spam checks a day",
      "A team of 20",
      "Priority email support",
    ],
    cta: { label: "Tell me when it opens", href: "/contact?topic=agency" },
    badge: "Coming soon",
    availability: "coming-soon",
  },
  {
    id: "selfhost",
    name: "Self-host",
    tagline: "Run the open-source code on your own Cloudflare account.",
    price: { monthly: 0, yearly: 0, currency: "USD" },
    priceNote: "You pay Cloudflare directly",
    submissionsPerMonth: null,
    recipientsPerForm: null,
    forms: null,
    historyDays: null,
    highlights: [
      "No submission limits from us",
      "Your own sending domain",
      "Your data in your own D1 database",
      "All features in the open-source code",
      SITE.githubPublic ? "Community support on GitHub" : "Community support",
    ],
    cta: { label: "Read the self-host guide", href: "/self-host" },
    badge: "Open source",
    availability: "coming-soon",
  },
];

export const hostedPlans = plans.filter((p) => p.id !== "selfhost");
export const getPlan = (id: PlanId) => plans.find((p) => p.id === id)!;

/** "Coming soon" when a price is not decided, "$0" for free, otherwise "$12". */
export function formatPrice(value: number | null, currency: PlanPrice["currency"] = "USD"): string {
  if (value === null) return "Coming soon";
  if (value === 0) return "$0";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

export const formatLimit = (n: number | null, unlimited = "Unlimited") =>
  n === null ? unlimited : new Intl.NumberFormat("en-US").format(n);

/**
 * Feature comparison matrix for /pricing. A cell is:
 *   true  = included, false = not included, string = included with this limit,
 *   "soon" = built but not switched on yet (on every plan).
 * Numbers come from src/server/app/features.ts (FREE_LIMITS, PRO_LIMITS, AGENCY_LIMITS) and the D1 `plans` table.
 */
export type Cell = boolean | string;
export interface MatrixRow {
  label: string;
  hint?: string;
  values: Record<PlanId, Cell>;
}
export interface MatrixGroup {
  group: string;
  rows: MatrixRow[];
}

const all = (v: Cell): Record<PlanId, Cell> => ({ free: v, pro: v, agency: v, selfhost: v });
/** Hosted limits per plan; self-hosting has the feature with limits you set. */
const tiers = (free: string, pro: string, agency: string, selfhost: Cell = true): Record<PlanId, Cell> => ({ free, pro, agency, selfhost });

/**
 * Telegram and Google Sheets are fully built and included on every plan, but stay "Coming soon" until the owner
 * sets their secrets (src/server/integrations/availability.ts). Flip these to true once they are switched on.
 */
const TELEGRAM_LIVE = false;
const SHEETS_LIVE = true;

export const featureMatrix: MatrixGroup[] = [
  {
    group: "Usage",
    rows: [
      {
        label: "Submissions per month",
        hint: "Shared by all forms on the account. Spam doesn't count.",
        values: { free: "500", pro: "20,000", agency: "50,000", selfhost: "Unlimited" },
      },
      { label: "Forms", values: all("Unlimited") },
      {
        label: "Verified recipients per form",
        values: { free: "2", pro: "5", agency: "20", selfhost: "Unlimited" },
      },
      {
        label: "Retention period",
        hint: "Submissions are deleted automatically when it ends. Spam is kept 7 days.",
        values: { free: "30 days", pro: "1 year or forever", agency: "1 year or forever", selfhost: "You decide" },
      },
    ],
  },
  {
    group: "Spam protection",
    rows: [
      { label: "Honeypot and content filter", values: all(true) },
      { label: "Turnstile, hCaptcha and reCAPTCHA v3", hint: "With your own site keys.", values: all(true) },
      { label: "Allowed domains", values: all(true) },
      { label: "Strict spam level", values: all(true) },
      { label: "Per-form spam rules", hint: "Block lists for words, emails, domains and countries, plus a duplicate filter.", values: all(true) },
      {
        label: "AI spam check",
        hint: "On by default. Checks per account per day; past it, submissions are stored without the check.",
        values: tiers("1,000 a day", "5,000 a day", "20,000 a day"),
      },
      { label: "Rate limits", values: all(true) },
    ],
  },
  {
    group: "Email delivery",
    rows: [
      { label: "Email to verified recipients only", values: all(true) },
      { label: "Reply-To set to the visitor", values: all(true) },
      { label: "Custom subject, sender name and redirect", values: all(true) },
      { label: "JSON / AJAX responses", values: all(true) },
      { label: "CC and BCC to verified recipients", values: all(true) },
      { label: "Email templates", hint: "Four preset layouts, or your own HTML.", values: all("Presets and custom HTML") },
      { label: "Routing rules", hint: "Send to a recipient only when a field matches.", values: all(true) },
      { label: "Daily digest", values: all(true) },
      {
        label: "Autoresponder to the visitor",
        hint: "Needs a captcha on the form. Cap per form per day.",
        values: tiers("100 a day", "500 a day", "1,000 a day"),
      },
    ],
  },
  {
    group: "Integrations and files",
    rows: [
      { label: "Integrations per form", values: all("Up to 5") },
      { label: "Webhooks", values: all(true) },
      { label: "Slack and Discord", values: all(true) },
      { label: "Telegram", values: all(TELEGRAM_LIVE ? true : "soon") },
      { label: "Google Sheets", values: all(SHEETS_LIVE ? true : "soon") },
      { label: "File uploads", hint: "Up to 5 files and 10 MB per submission.", values: all(true) },
      { label: "Upload storage", values: tiers("1 GB a month", "10 GB a month", "20 GB a month") },
    ],
  },
  {
    group: "Inbox and API",
    rows: [
      { label: "Search, spam folder, star and archive", values: all(true) },
      { label: "Notes, lead status and editing", values: all(true) },
      { label: "Insights chart and source / UTM tracking", values: all(true) },
      { label: "CSV and JSON export", values: all(true) },
      { label: "REST API and MCP server", hint: "Each key gets 1,000 requests an hour.", values: tiers("3 keys", "10 keys", "10 keys") },
    ],
  },
  {
    group: "Team and support",
    rows: [
      {
        label: "Team seats",
        hint: "People you invite besides the owner. Roles: admin and member.",
        values: tiers("3", "5", "20"),
      },
      {
        label: "Support",
        values: { free: "Community", pro: "Email", agency: "Priority email", selfhost: "Community" },
      },
    ],
  },
];
