/**
 * Build-time doc links for the marketing pages. The docs lane can add or move guides, so pages ask for a doc by
 * its id (path under src/content/docs, without .md) and fall back to a section of the docs home when it doesn't
 * exist yet. Nothing here runs in the browser.
 */
import { getCollection } from "astro:content";

let ids: Set<string> | undefined;

async function docIds(): Promise<Set<string>> {
  ids ??= new Set((await getCollection("docs")).map((e) => e.id));
  return ids;
}

/** First existing doc among `candidates` as "/docs/<id>", else `fallback`. */
export async function docHref(candidates: string | string[], fallback = "/docs"): Promise<string> {
  const have = await docIds();
  for (const id of Array.isArray(candidates) ? candidates : [candidates]) {
    if (have.has(id)) return `/docs/${id}`;
  }
  return fallback;
}

/** Resolve a map of name → candidate ids in one go. */
export async function docHrefs<K extends string>(
  map: Record<K, string | string[]>,
  fallback = "/docs",
): Promise<Record<K, string>> {
  const out = {} as Record<K, string>;
  for (const key of Object.keys(map) as K[]) out[key] = await docHref(map[key], fallback);
  return out;
}

/** Docs the marketing pages link to. Candidates are tried in order (new planned slug first, current slug next). */
export const DOC_CANDIDATES = {
  quickstart: ["getting-started/quickstart"],
  staticSite: ["getting-started/static-site-contact-form"],
  reservedFields: ["forms/reserved-fields"],
  redirects: ["forms/redirects"],
  javascript: ["forms/javascript"],
  submitApi: ["reference/submit-api"],
  spamProtection: ["features/spam-protection"],
  turnstile: ["features/turnstile", "features/spam-protection"],
  emailNotifications: ["features/email-notifications"],
  emailsInSpam: ["help/emails-in-spam", "features/email-notifications"],
  dashboard: ["features/dashboard"],
  securityPrivacy: ["help/security-privacy"],
  faq: ["help/faq"],
  selfHost: ["self-hosting/cloudflare"],
  migrateWeb3forms: ["reference/migrating-from-web3forms"],
  migrateFormspree: ["reference/migrating-from-formspree"],
  migrateNetlify: ["reference/migrating-from-netlify-forms"],
} satisfies Record<string, string[]>;

export type DocKey = keyof typeof DOC_CANDIDATES;

/** All the links above, resolved. Unknown or missing docs fall back to the docs home. */
export const commonDocs = () => docHrefs(DOC_CANDIDATES);
