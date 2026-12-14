/**
 * Comparison data: the one source for /compare/* and the /alternatives hub (docs/plan/05-website-and-seo.md §4).
 * Rules: plain-text names only, every competitor value has a public source URL and the date it was read, and
 * anything a page doesn't state is "Not documented", never "No". Paraphrased, never copied.
 * Re-check every value before bumping `reviewed`; log the change in `changes`.
 */

export type CriterionId =
  | "host"
  | "freeTier"
  | "paidEntry"
  | "openSource"
  | "selfHost"
  | "captcha"
  | "allowedDomains"
  | "json"
  | "uploads"
  | "integrations"
  | "sheets"
  | "api"
  | "retention"
  | "hosting";

/** Same criteria, same order, for every competitor (plan §4 rule 5). */
export const CRITERIA: { id: CriterionId; label: string }[] = [
  { id: "host", label: "Where your site can be hosted" },
  { id: "freeTier", label: "Free tier" },
  { id: "paidEntry", label: "Entry paid price" },
  { id: "openSource", label: "Open source" },
  { id: "selfHost", label: "Self-host option" },
  { id: "captcha", label: "Captcha options" },
  { id: "allowedDomains", label: "Restrict to your domains" },
  { id: "json", label: "JSON request bodies" },
  { id: "uploads", label: "File uploads" },
  { id: "integrations", label: "Webhooks and integrations" },
  { id: "sheets", label: "Google Sheets" },
  { id: "api", label: "API to read submissions" },
  { id: "retention", label: "Submission history on the free plan" },
  { id: "hosting", label: "Hosting and data location" },
];

/** Our side. Facts from docs/audit/site-02-content-gap.md §d, src/server/app/features.ts and owner decisions of 2026-12-14. */
export const US: Record<CriterionId, string> = {
  host: "Any host: you post to our endpoint",
  freeTier: "Every feature, with 500 submissions a month, unlimited forms and 2 verified recipients per form",
  paidEntry: "Pro US$15 a month or US$149 a year; payments open soon",
  openSource: "Yes, AGPL-3.0",
  selfHost: "Yes, on your own Cloudflare account",
  captcha: "Turnstile, hCaptcha or reCAPTCHA v3 on every plan, with your own keys",
  allowedDomains: "Every plan, up to 20 domains; other origins get a 403",
  json: "Yes, plus URL-encoded and multipart",
  uploads: "Yes, on the Free plan: up to 5 files and 10 MB per submission; switched on per form",
  integrations: "Webhooks, Slack, Discord and Google Sheets on the Free plan; Telegram coming soon",
  sheets: "Yes, built in and on the Free plan; no Zapier needed",
  api: "Yes, a REST API and an MCP server with scoped API keys, on the Free plan",
  retention: "30 days, then deleted automatically; spam after 7 days",
  hosting: "Cloudflare Workers and D1",
};

export interface Fact {
  value: string;
  source: string;
  /** Extra note shown after the source, e.g. "verified manually". */
  note?: string;
}

export interface Competitor {
  slug: string;
  name: string;
  /** YYYY-MM-DD: every row was read on this date. Also drives the sitemap lastmod via REVIEWED in the page. */
  reviewed: string;
  /** One-paragraph neutral summary of the other service. */
  summary: string;
  facts: Record<CriterionId, Fact>;
  /** At least two honest reasons to pick them (plan §4 rule 7). */
  chooseThem: string[];
  chooseUs: string[];
  /** Every paid and free tier, as listed on the source page on `pricing.read`. Shown as "<name> Pricing". */
  pricing?: Pricing;
  changes: { date: string; text: string }[];
}

export interface PricingTier {
  name: string;
  /** Price as listed, e.g. "US$15 a month or US$120 a year". */
  price: string;
  submissions: string;
  /** Notable limits and features of this tier, paraphrased. */
  notes: string;
}

export interface Pricing {
  tiers: PricingTier[];
  source: string;
  /** YYYY-MM-DD the page was read. */
  read: string;
  /** Anything odd about the source page, e.g. two different prices shown. */
  note?: string;
}

const W3F_LLMS = "https://web3forms.com/llms.txt";
const W3F_DOCS = "https://docs.web3forms.com";

export const web3forms: Competitor = {
  slug: "web3forms",
  name: "Web3Forms",
  reviewed: "2026-12-13",
  summary:
    "An established hosted form-to-email service with a free plan and Starter, Pro and Agency tiers. Its paid plans include integrations, file uploads, an autoresponder and a submissions API.",
  facts: {
    host: { value: "Any host: you post to their endpoint", source: `${W3F_DOCS}/getting-started/api-reference.md` },
    freeTier: { value: "250 submissions a month, unlimited forms", source: W3F_LLMS },
    paidEntry: { value: "Starter US$49 a year; Pro US$15 a month or US$149 a year", source: W3F_LLMS, note: "as listed on that date" },
    openSource: { value: "Not documented", source: W3F_DOCS },
    selfHost: { value: "Not documented", source: W3F_DOCS },
    captcha: {
      value: "hCaptcha on Free with a shared site key; reCAPTCHA v3 and Turnstile on paid plans",
      source: `${W3F_DOCS}/getting-started/customizations/spam-protection/hcaptcha.md`,
    },
    allowedDomains: { value: "Paid plans (restrict to domain)", source: `${W3F_DOCS}/getting-started/pro-features/restrict-to-domain.md` },
    json: { value: "Yes, plus URL-encoded and multipart", source: `${W3F_DOCS}/getting-started/troubleshooting.md` },
    uploads: { value: "Pro and Agency plans", source: `${W3F_DOCS}/getting-started/pro-features/file-attachments.md` },
    integrations: {
      value: "Webhook, Slack, Discord, Telegram and Google Sheets on paid plans",
      source: `${W3F_DOCS}/getting-started/integrations.md`,
    },
    sheets: {
      value: "Pro plan only; built in, marked beta in its docs",
      source: `${W3F_DOCS}/getting-started/integrations/google-sheets`,
      note: "checked 13 December 2026",
    },
    api: { value: "Submissions REST API on paid plans", source: `${W3F_DOCS}/getting-started/submissions-api.md` },
    retention: { value: "30 days of history", source: W3F_LLMS },
    hosting: { value: "AWS, US East region", source: `${W3F_DOCS}/getting-started/faq.md` },
  },
  pricing: {
    source: W3F_LLMS,
    read: "2026-12-13",
    tiers: [
      { name: "Free", price: "US$0", submissions: "250 a month", notes: "Unlimited forms and domains, hCaptcha, honeypot, custom redirect, 30 days of history" },
      { name: "Starter", price: "US$49 a year", submissions: "5,000 a month", notes: "3 months of history; no file uploads or autoresponder; aimed at students, early startups and non-profits" },
      { name: "Pro", price: "US$15 a month or US$149 a year", submissions: "10,000 a month", notes: "File uploads (5 GB), autoresponder, reCAPTCHA v3 and Turnstile, webhooks and integrations, CC and several recipients, domain restriction, 1 year of history, 3 seats" },
      { name: "Agency", price: "US$39 a month or US$399 a year", submissions: "20,000 a month", notes: "20 linked email addresses, 10 seats, 10 GB of file storage, dedicated support" },
    ],
    note: "Paid through Paddle, with tax added at checkout and a 7-day refund policy, as listed on that date.",
  },
  chooseThem: [
    "You want a service with a long track record rather than one at v0.1.",
    "You need a Telegram integration today.",
    "You want hCaptcha without creating your own keys.",
  ],
  chooseUs: [
    "You want to read and run the source code, or host it on your own Cloudflare account.",
    "You want 500 free submissions a month and captchas and allowed domains on the free plan.",
    "You like the rule that only confirmed addresses receive mail, with plain notifications and no tracking.",
    "You want submissions in Google Sheets without a paid plan.",
  ],
  changes: [
    { date: "2026-12-12", text: "First published." },
    { date: "2026-12-13", text: "Added a Google Sheets row from the Web3Forms Google Sheets docs, and updated our side now that uploads, integrations and the API are live." },
    {
      date: "2026-12-13",
      text: "Updated our captcha, allowed-domains and retention rows to match shipped code. Re-checked every Web3Forms row against their docs and llms.txt; corrected the Pro price and the domain-restriction plan.",
    },
    {
      date: "2026-12-13",
      text: "Added every Web3Forms pricing tier from llms.txt, and sections on its access key and safety, sourced from its FAQ and troubleshooting docs.",
    },
  ],
};

const FS_PLANS = "https://formspree.io/plans";
const FS_HELP = "https://help.formspree.io/articles";

export const formspree: Competitor = {
  slug: "formspree",
  name: "Formspree",
  reviewed: "2026-12-13",
  summary:
    "A long-running hosted form backend with a free plan and Personal, Professional and Business tiers. It has a large plugin catalogue, file uploads on paid plans and a submissions API on the higher tiers.",
  facts: {
    host: { value: "Any host: you post to their endpoint", source: `${FS_HELP}/building-your-form/submit-forms-with-javascript-ajax` },
    freeTier: { value: "50 submissions a month, unlimited forms", source: FS_PLANS },
    paidEntry: { value: "Personal: US$15 a month billed monthly, or US$120 a year", source: FS_PLANS, note: "as listed on that date" },
    openSource: { value: "Not documented", source: FS_PLANS },
    selfHost: { value: "Not documented", source: FS_PLANS },
    captcha: {
      value: "reCAPTCHA on all plans; hCaptcha and Turnstile with your own keys (plan not stated)",
      source: `${FS_HELP}/form-and-project-settings/recaptcha-settings`,
    },
    allowedDomains: {
      value: "All plans; posts from other domains go to spam",
      source: `${FS_HELP}/form-and-project-settings/restrict-to-domain`,
    },
    json: { value: "Yes, with an Accept: application/json header", source: `${FS_HELP}/building-your-form/submit-forms-with-javascript-ajax` },
    uploads: { value: "Personal plan and above; 25 MB per file", source: `${FS_HELP}/building-your-form/file-uploads` },
    integrations: {
      value: "Slack, Discord and Telegram on all plans; webhooks on Professional and Business",
      source: `${FS_HELP}/plugins/plugins`,
    },
    sheets: { value: "Paid plans, from Personal (US$15 a month billed monthly)", source: FS_PLANS, note: "checked 13 December 2026" },
    api: { value: "Professional and Business plans", source: `${FS_HELP}/the-forms-api/form-submissions-api` },
    retention: {
      value: "Last 30 days shown; older submissions visible after upgrading",
      source: `${FS_HELP}/account-management/account-limits`,
    },
    hosting: { value: "United States; provider not named", source: "https://formspree.io/legal/privacy-policy" },
  },
  pricing: {
    source: FS_PLANS,
    read: "2026-12-13",
    tiers: [
      { name: "Free", price: "US$0", submissions: "50 a month", notes: "Unlimited forms, 1 user, 2 linked emails, no file uploads, last 30 days of submissions in the dashboard, email and chat plugins (Slack, Discord, Telegram, WhatsApp)" },
      { name: "Personal", price: "US$15 a month or US$120 a year", submissions: "200 a month", notes: "Unlimited linked emails, 1 GB of file uploads, full submission history, productivity plugins" },
      { name: "Professional", price: "US$30 a month or US$240 a year", submissions: "2,000 a month", notes: "2 team members, 5 GB of uploads, submissions API, webhooks, autoresponses, extra spam controls, CRM and newsletter plugins" },
      { name: "Business", price: "US$90 a month or US$720 a year", submissions: "20,000 a month", notes: "Unlimited team members, 10 GB of uploads, rules engine, custom honeypot and spam rules, custom email templates and domains, priority support" },
      { name: "Custom", price: "Contact sales", submissions: "Unlimited", notes: "Phone support, SLA and onboarding" },
    ],
    note: "The plan cards show the monthly prices above; the comparison grid on the same page shows US$10, US$20 and US$60, which match the yearly prices divided by 12. Files are capped at 25 MB each.",
  },
  chooseThem: [
    "You want a mature service with years of track record.",
    "You need CRM or newsletter plugins.",
    "You want Slack or Discord messages on the free plan.",
  ],
  chooseUs: [
    "You want 500 free submissions a month instead of 50.",
    "You want a custom redirect and CSV export on the free plan.",
    "You want open-source code you can self-host on your own Cloudflare account.",
    "You want submissions in Google Sheets without a paid plan.",
  ],
  changes: [
    { date: "2026-12-13", text: "First published." },
    { date: "2026-12-13", text: "Added every Formspree pricing tier from formspree.io/plans and answers to common questions about its free plan." },
    { date: "2026-12-13", text: "Added a Google Sheets row from formspree.io/plans, and updated our side now that uploads, integrations and the API are live." },
  ],
};

const NF_DOCS = "https://docs.netlify.com";

export const netlifyForms: Competitor = {
  slug: "netlify-forms",
  name: "Netlify Forms",
  reviewed: "2026-12-13",
  summary:
    "The form handling built into Netlify hosting. Netlify finds forms in your HTML when it deploys the site, so there is no separate endpoint or key, and submissions appear in the Netlify dashboard.",
  facts: {
    host: {
      value: "Sites deployed on Netlify; forms are detected when Netlify deploys the site",
      source: `${NF_DOCS}/forms/setup/`,
    },
    freeTier: {
      value: "Form submissions are free on credit-based plans; Free includes 300 credits a month for other usage",
      source: `${NF_DOCS}/manage/forms/usage-and-billing/`,
      note: "credit-based plans, accounts from September 2025",
    },
    paidEntry: { value: "Personal: US$9 a month with 1,000 credits", source: "https://www.netlify.com/pricing/" },
    openSource: { value: "Not documented", source: `${NF_DOCS}/forms/setup/` },
    selfHost: { value: "Not documented", source: `${NF_DOCS}/forms/setup/` },
    captcha: {
      value: "reCAPTCHA 2 (Netlify's or your own keys), plus Akismet filtering and a honeypot",
      source: `${NF_DOCS}/forms/spam-filters/`,
    },
    allowedDomains: { value: "Not documented", source: `${NF_DOCS}/forms/spam-filters/` },
    json: { value: "No: URL-encoded, or multipart for files", source: `${NF_DOCS}/forms/setup/` },
    uploads: { value: "Yes; 8 MB per request", source: `${NF_DOCS}/forms/setup/` },
    integrations: { value: "Email, webhooks and Slack", source: `${NF_DOCS}/forms/notifications/` },
    sheets: { value: "No: through Zapier only", source: `${NF_DOCS}/manage/forms/notifications/`, note: "checked 13 December 2026" },
    api: { value: "Yes, through the Netlify API", source: `${NF_DOCS}/forms/submissions/` },
    retention: { value: "Not documented", source: `${NF_DOCS}/forms/submissions/` },
    hosting: { value: "Netlify; region not documented", source: `${NF_DOCS}/forms/submissions/` },
  },
  pricing: {
    source: "https://www.netlify.com/pricing/",
    read: "2026-12-13",
    tiers: [
      { name: "Free", price: "US$0", submissions: "Forms free and unlimited on credit-based plans", notes: "300 credits a month for other usage" },
      { name: "Personal", price: "US$9 a month", submissions: "Forms free and unlimited on credit-based plans", notes: "1,000 credits a month" },
      { name: "Pro", price: "US$20 a month", submissions: "Forms free and unlimited on credit-based plans", notes: "3,000 credits a month, unlimited members" },
      { name: "Enterprise", price: "Not listed", submissions: "Forms free and unlimited on credit-based plans", notes: "Unlimited credits" },
      { name: "Legacy Free, Starter and Pro", price: "Older accounts", submissions: "100 per site a month", notes: "Pro legacy lists US$19 and up when you go over; usage moves the site to the next forms level automatically" },
    ],
    note: "Plan prices and credits from netlify.com/pricing; \"Forms are free and unlimited\" on credit-based plans from docs.netlify.com/manage/forms/usage-and-billing/; legacy limits from docs.netlify.com/manage/billing/billing-for-legacy-plans/legacy-pricing-plans/.",
  },
  chooseThem: [
    "Your site is already on Netlify and you want forms with no endpoint, key or extra account.",
    "You want Akismet spam filtering.",
  ],
  chooseUs: [
    "Your site is hosted somewhere else, such as Cloudflare Pages, GitHub Pages or Vercel, or might move.",
    "You want to post JSON with fetch.",
    "You want open-source code, Turnstile or hCaptcha, and a stated retention period.",
    "You want submissions in Google Sheets without setting up Zapier.",
  ],
  changes: [
    { date: "2026-12-13", text: "First published." },
    {
      date: "2026-12-13",
      text: "Added plan pricing, legacy form limits, how form detection works and common reasons forms stop working, from Netlify's pricing page, setup and troubleshooting docs.",
    },
    { date: "2026-12-13", text: "Added a Google Sheets row from Netlify's form notifications docs, and updated our side now that uploads, integrations and the API are live." },
  ],
};

const FSUB_HOME = "https://formsubmit.co/";
const FSUB_DOCS = "https://formsubmit.co/documentation";
const FSUB_HELP = "https://formsubmit.co/help";

export const formsubmit: Competitor = {
  slug: "formsubmit",
  name: "FormSubmit",
  reviewed: "2026-12-14",
  summary:
    "A free form-to-email service run by Devro LABS that needs no account. You put your email address in the form's action URL and confirm it once. Settings live in underscore fields in your HTML, and it says it has handled over 6 million submissions from more than 400,000 websites.",
  facts: {
    host: { value: "Any web server; pages opened from a local file fail", source: FSUB_HELP },
    freeTier: { value: "No stated limit: unlimited forms and submissions for each email address", source: FSUB_DOCS },
    paidEntry: { value: "None listed; the service is free", source: FSUB_HOME, note: "no paid plans described on that date" },
    openSource: { value: "Not documented", source: FSUB_HOME },
    selfHost: { value: "Not documented", source: FSUB_HOME },
    captcha: { value: "reCAPTCHA v2 and v3, on by default; can be switched off per form, plus an optional honeypot", source: FSUB_HELP },
    allowedDomains: { value: "Not documented", source: FSUB_DOCS },
    json: { value: "An AJAX endpoint that answers in JSON, even cross-origin", source: FSUB_DOCS },
    uploads: { value: "Yes, up to 10 MB in total per submission; files aren't kept afterwards", source: FSUB_DOCS },
    integrations: { value: "One webhook per form, set in a hidden _webhook field", source: FSUB_DOCS },
    sheets: { value: "Not documented", source: FSUB_DOCS },
    api: { value: "Yes, an archive API limited to 5 calls a day; uploaded files aren't included", source: FSUB_DOCS },
    retention: { value: "30 days", source: FSUB_DOCS },
    hosting: { value: "Not documented", source: FSUB_HOME },
  },
  chooseThem: [
    "You want no account at all: paste your address into the form, confirm one email and you're done.",
    "You expect more than 500 submissions a month and want to pay nothing.",
    "You want a service that has run for years and says it has handled over 6 million submissions.",
  ],
  chooseUs: [
    "You want a dashboard where you can read, search, export and delete submissions.",
    "You'd rather not put your email address, CC list or webhook URL in your page's source.",
    "You want Turnstile or hCaptcha instead of reCAPTCHA, allowed domains and spam rules you control.",
    "You want Slack, Discord, Google Sheets and an API that allows 1,000 requests an hour.",
    "You want to read the source code or run your own copy on Cloudflare.",
  ],
  changes: [{ date: "2026-12-14", text: "First published. Every FormSubmit row read from its home page, documentation and help pages." }],
};

export const competitors: Competitor[] = [web3forms, formspree, netlifyForms];

/**
 * Short profiles for /alternatives. Same rules as above: read on `read`, paraphrased, "Not documented" when the
 * page doesn't say. Where a service's own pages disagree, `caveat` says so.
 */
export interface Profile {
  name: string;
  /** One or two plain sentences on what it is and how a form connects. */
  what: string;
  freeTier: string;
  notable: string;
  caveat?: string;
  sources: string[];
  read: string;
  /** Slug of a full /compare page, when there is one. */
  compare?: string;
}

export const profiles: Profile[] = [
  {
    name: "FormSubmit",
    what: "A form-to-email service with no sign-up. You put your email address in the form's action URL, and the first submission sends you a confirmation email. After confirming you get a random string you can use in place of the address so it isn't visible in your page.",
    freeTier: "Free to set up; its documentation mentions unlimited forms and submissions and no paid plans are described",
    notable: "reCAPTCHA on by default, an AJAX endpoint, file uploads up to 10 MB in total, and underscore fields such as _next, _subject, _cc, _template and _autoresponse",
    caveat: "Submissions are kept for 30 days, uploaded files aren't kept, and API access to the archive is limited to 5 calls a day.",
    sources: ["https://formsubmit.co/", "https://formsubmit.co/documentation"],
    read: "2026-12-13",
    compare: "formsubmit",
  },
  {
    name: "Forminit (formerly Getform)",
    what: "A hosted form backend that used to be called Getform. getform.io now redirects to forminit.com, and the site says Getform is now Forminit. You post your own form to a Forminit endpoint and it stores the submission and sends notifications.",
    freeTier: "1 form, 250 submissions a month and 100 MB of file storage; Pro is US$16 a month or US$190 a year for 5,000 submissions",
    notable: "Webhooks, Slack, Discord, Zapier, CSV export and a workflow builder listed on Free; Turnstile, reCAPTCHA or hCaptcha; a REST API; data stored on AWS in Ireland",
    caveat: "The pricing page's comparison table shows different monthly prices (US$19 and US$99) from its plan headers (US$16 and US$50).",
    sources: ["https://forminit.com/", "https://forminit.com/pricing"],
    read: "2026-12-13",
  },
  {
    name: "Basin",
    what: "A form backend with a no-code form builder. You set your form's action to a Basin endpoint and manage notifications, spam filters and integrations from its dashboard.",
    freeTier: "1 form, 50 submissions a month, 30 days of data retention and 100 MB of uploads; Starter is US$12.50 a month billed yearly for 250 submissions",
    notable: "Turnstile, reCAPTCHA and hCaptcha, an AI spam checker, country blocking, webhooks, Zapier, Google Sheets and Slack; submissions over the cap are accepted and billed as overage",
    sources: ["https://usebasin.com/", "https://usebasin.com/pricing"],
    read: "2026-12-13",
  },
  {
    name: "Formcarry",
    what: "A form API for forms you write yourself. Your form posts to a per-form URL on formcarry.com, and Formcarry stores the submission, emails you and filters spam.",
    freeTier: "The free Baby plan has 1 form and 50 submissions a month; Starter is US$6 a month (US$5 billed yearly) for 500",
    notable: "Spam filtering on by default plus reCAPTCHA, CSV and JSON export, webhooks and Zapier, and white-label emails from your own domain",
    caveat: "The pricing page lists file upload on the free plan, while the home page says uploads need a paid plan.",
    sources: ["https://formcarry.com/", "https://formcarry.com/pricing"],
    read: "2026-12-13",
  },
];

export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
