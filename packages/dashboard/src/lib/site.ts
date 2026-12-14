/** Marketing site origin: the Astro dev server on the same host in dev, the main domain in production. */
export const SITE_ORIGIN = import.meta.env.DEV
  ? `${window.location.protocol}//${window.location.hostname}:4322`
  : "https://webfreeform.com";

export const siteUrl = (path: string) => `${SITE_ORIGIN}${path}`;

/** Our own docs pages, used by the dashboard's help links. */
export const DOCS = {
  home: "/docs",
  quickstart: "/docs/getting-started/quickstart",
  htmlForms: "/docs/forms/html-forms",
  reservedFields: "/docs/forms/reserved-fields",
  faq: "/docs/help/faq",
  submitApi: "/docs/reference/submit-api",
  spam: "/docs/features/spam-protection",
  email: "/docs/features/email-notifications",
  webhooks: "/docs/features/webhooks",
  redirects: "/docs/forms/redirects",
  dashboard: "/docs/features/dashboard",
} as const;

/** Public API origin (api.<domain>). In dev the Vite server proxies the API paths to the Worker. */
export const API_ORIGIN = import.meta.env.DEV ? window.location.origin : "https://api.webfreeform.com";
