import type { Env } from "./env";

/**
 * Content filter. Flagged submissions are stored in the spam folder and never emailed or delivered.
 * No ML and no external calls: every rule is a cheap check on the submitted text.
 *
 * `level` (forms.spam_level):
 * - "basic": more than 3 links, a known spam keyword, or a submitter email on the blocked-domain list.
 * - "strict": basic, plus more than 1 link, any link in a name field, Latin and Cyrillic letters mixed inside one
 *   word (or Cyrillic next to CJK), shouting (mostly capital letters), a letter repeated 8+ times, and a submit
 *   less than 3 s after the page loaded (from the optional `_t` field the client script adds).
 *
 * The reason string is stored in submissions.spam_reason; the dashboard turns it into a label.
 */
export type SpamLevel = "basic" | "strict";

const KEYWORDS = ["viagra", "casino", "crypto investment", "seo services", "backlinks", "loan offer"];

/** Hidden field the client script (public/client/wff.js) fills with the milliseconds between page load and submit. */
export const TIMING_FIELD = "_t";
/** Strict level: a human needs at least this long to fill in a form. */
export const MIN_FILL_MS = 3000;

export interface SpamContext {
  /** Milliseconds between the form being shown and submitted (from `_t`); null or missing = unknown. */
  elapsedMs?: number | null;
}

const NAME_KEY_RE = /^(?:your[\s_-]?|full[\s_-]?|first[\s_-]?|last[\s_-]?|given[\s_-]?|family[\s_-]?|sur)?name$|^[fl]name$/i;
const LINK_RE =
  /https?:\/\/|www\.|\[url|<a\s|\b[a-z0-9-]{2,}\.(?:com|net|org|info|biz|ru|cn|xyz|top|site|online|click|link|shop|store|io|co|me|tk|ml|ga|cf|gq)\b/i;
const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const CYRILLIC_RE = /\p{Script=Cyrillic}/u;
const LATIN_RE = /\p{Script=Latin}/u;
const REPEAT_RE = /([\p{L}!?$])\1{7,}/u;

/** Latin and Cyrillic letters inside one word ("frее" with Cyrillic е) is a filter-dodging trick; or Cyrillic next to CJK. */
function scriptMix(text: string): boolean {
  if (!CYRILLIC_RE.test(text)) return false;
  if (CJK_RE.test(text)) return true;
  for (const word of text.split(/[^\p{L}\p{M}]+/u)) {
    if (word.length > 1 && LATIN_RE.test(word) && CYRILLIC_RE.test(word)) return true;
  }
  return false;
}

/** At least 20 cased letters and 90% or more of them capitals. */
function shouting(value: string): boolean {
  const upper = value.match(/\p{Lu}/gu)?.length ?? 0;
  const lower = value.match(/\p{Ll}/gu)?.length ?? 0;
  const total = upper + lower;
  return total >= 20 && upper / total >= 0.9;
}

/** Synchronous content rules (no blocked-domain lookup). Returns the reason, or null when the text looks fine. */
export function checkSpam(fields: Record<string, string>, level: SpamLevel = "basic", ctx: SpamContext = {}): string | null {
  const values = Object.values(fields);
  const text = values.join("\n");
  const lower = text.toLowerCase();
  const links = lower.match(/https?:\/\//g)?.length ?? 0;
  if (links > (level === "strict" ? 1 : 3)) return `links:${links}`;
  const hit = KEYWORDS.find((k) => lower.includes(k));
  if (hit) return `keyword:${hit}`;
  if (level !== "strict") return null;

  for (const [k, v] of Object.entries(fields)) if (NAME_KEY_RE.test(k.trim()) && LINK_RE.test(v)) return "name_link";
  if (scriptMix(text)) return "script_mix";
  if (values.some(shouting)) return "all_caps";
  if (values.some((v) => REPEAT_RE.test(v))) return "repeated_chars";
  if (typeof ctx.elapsedMs === "number" && ctx.elapsedMs >= 0 && ctx.elapsedMs < MIN_FILL_MS) return "too_fast";
  return null;
}

/**
 * Read and remove the `_t` timing field (it is not form content, so it is never stored or emailed).
 * Accepts whole milliseconds only; anything else counts as unknown.
 */
export function takeElapsed(fields: Record<string, string>): number | null {
  if (!Object.prototype.hasOwnProperty.call(fields, TIMING_FIELD)) return null;
  const raw = String(fields[TIMING_FIELD]).trim();
  delete fields[TIMING_FIELD];
  return /^\d{1,10}$/.test(raw) ? Number(raw) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Blocked submitter email domains (blocked_domains kind='email', plus a built-in list of throwaway-mail providers).

/** Always blocked, even before the platform list in D1 is filled. Entries starting with "." are TLDs. */
export const DEFAULT_BLOCKED_EMAIL_DOMAINS: readonly string[] = [
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamailblock.com",
  "sharklasers.com",
  "grr.la",
  "10minutemail.com",
  "10minutemail.net",
  "temp-mail.org",
  "tempmail.com",
  "tempmailo.com",
  "tempail.com",
  "throwawaymail.com",
  "yopmail.com",
  "yopmail.net",
  "trashmail.com",
  "trashmail.de",
  "getnada.com",
  "dispostable.com",
  "maildrop.cc",
  "mailnesia.com",
  "mintemail.com",
  "fakeinbox.com",
  "spamgourmet.com",
  "mohmal.com",
  "emailondeck.com",
  "mailcatch.com",
  "moakt.com",
  "burnermail.io",
  "getairmail.com",
];

export const BLOCKED_EMAIL_KV_KEY = "blocked:email:v1";
const KV_TTL_SECONDS = 3600;
const MEMORY_TTL_MS = 5 * 60_000;
let memory: { at: number; set: Set<string> } | null = null;

/** Test hook: forget the per-isolate copy. */
export function resetBlockedDomainCache() {
  memory = null;
}

/**
 * The blocked email domains: per-isolate memory (5 min), then KV (1 h), then D1. Never throws: on any storage
 * error it falls back to the built-in list, so a KV or D1 hiccup can't fail a submission.
 */
export async function blockedEmailDomains(env: Pick<Env, "DB" | "CACHE">, now = Date.now()): Promise<Set<string>> {
  if (memory && now - memory.at < MEMORY_TTL_MS) return memory.set;
  const set = new Set(DEFAULT_BLOCKED_EMAIL_DOMAINS);
  try {
    let list = (await env.CACHE.get(BLOCKED_EMAIL_KV_KEY, "json")) as string[] | null;
    if (!Array.isArray(list)) {
      const { results } = await env.DB.prepare(`SELECT domain FROM blocked_domains WHERE kind = 'email' LIMIT 20000`).all<{ domain: string }>();
      list = results.map((r) => r.domain.trim().toLowerCase()).filter(Boolean);
      await env.CACHE.put(BLOCKED_EMAIL_KV_KEY, JSON.stringify(list), { expirationTtl: KV_TTL_SECONDS });
    }
    for (const d of list) if (typeof d === "string" && d) set.add(d.toLowerCase());
  } catch (e) {
    console.warn("blocked domains unavailable", e instanceof Error ? e.message : String(e));
  }
  memory = { at: now, set };
  return set;
}

/** The blocked entry an address falls under (its domain, a parent domain, or a ".tld" entry), or null. */
export function blockedDomainOf(email: string, blocked: ReadonlySet<string>): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const domain = email.slice(at + 1).trim().toLowerCase().replace(/\.$/, "");
  if (!domain) return null;
  const labels = domain.split(".");
  for (let i = 0; i < labels.length; i++) {
    const candidate = labels.slice(i).join(".");
    if (blocked.has(candidate)) return candidate;
    if (blocked.has(`.${candidate}`)) return `.${candidate}`;
  }
  return null;
}

/** For other modules (the autoresponder skips these addresses too). */
export async function isBlockedEmail(env: Pick<Env, "DB" | "CACHE">, email: string): Promise<boolean> {
  return blockedDomainOf(email, await blockedEmailDomains(env)) !== null;
}

/**
 * The full check /submit runs: takes the `_t` timing field out of `fields` (it is never stored), runs the content
 * rules for the form's level, then checks every `email` field against the blocked-domain list.
 * `level` null = the form's spam filter is off: only `_t` is removed.
 */
export async function checkSubmissionSpam(
  env: Pick<Env, "DB" | "CACHE">,
  fields: Record<string, string>,
  level: SpamLevel | null,
): Promise<string | null> {
  const elapsedMs = takeElapsed(fields);
  if (level === null) return null;
  const content = checkSpam(fields, level, { elapsedMs });
  if (content) return content;
  const emails = Object.entries(fields)
    .filter(([k, v]) => k.trim().toLowerCase() === "email" && v.includes("@"))
    .map(([, v]) => v);
  if (emails.length === 0) return null;
  const blocked = await blockedEmailDomains(env);
  for (const e of emails) {
    const hit = blockedDomainOf(e, blocked);
    if (hit) return `blocked_domain:${hit}`;
  }
  return null;
}

/**
 * Is the hidden `botcheck` honeypot filled in? Bots fill every field. An unchecked checkbox bound with React Hook
 * Form or v-model is sent in JSON as `false`, which arrives as the text "false" (or "0"/"off"); those are a real
 * visitor, so they don't count. Anything else non-blank is a bot.
 */
export function honeypotTripped(value: string | undefined): boolean {
  const v = (value ?? "").trim().toLowerCase();
  return v !== "" && v !== "false" && v !== "0" && v !== "off";
}
