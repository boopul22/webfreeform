/**
 * Where a visitor came from (W1-C). The client script (public/client/wff.js) adds hidden `_utm_*` and `_referrer`
 * fields from the first page of the visit; a plain HTML form can send the same names itself. They are reserved
 * names (parse.ts RESERVED): never form content, stored as one small JSON object in submissions.source_meta.
 */

export interface SourceMeta {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  /** Origin + path of the referring page (query and fragment dropped: they can carry personal data). */
  referrer?: string;
  /** Lower-case host of the referrer, for the Insights "top sources" count. */
  referrer_host?: string;
}

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;
export const SOURCE_VALUE_MAX = 100;
export const REFERRER_MAX = 300;

/** Control characters, bidi overrides and zero-width characters removed; whitespace collapsed; capped. */
const clean = (v: string | undefined, max: number) =>
  (v ?? "")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** The referrer as origin + path, http(s) only, or null. */
export function cleanReferrer(raw: string | undefined): { referrer: string; host: string } | null {
  const v = clean(raw, 2048);
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return { referrer: `${u.origin}${u.pathname}`.slice(0, REFERRER_MAX), host: u.hostname.toLowerCase().replace(/^www\./, "").slice(0, SOURCE_VALUE_MAX) };
  } catch {
    return null;
  }
}

/** Build source_meta from the raw posted fields. null when the post carried none of them. */
export function sourceMetaFrom(raw: Record<string, string | undefined>): SourceMeta | null {
  const out: SourceMeta = {};
  for (const k of UTM_KEYS) {
    const v = clean(raw[`_${k}`], SOURCE_VALUE_MAX);
    if (v) out[k] = v;
  }
  const ref = cleanReferrer(raw._referrer);
  if (ref) {
    out.referrer = ref.referrer;
    out.referrer_host = ref.host;
  }
  return Object.keys(out).length ? out : null;
}

/** Parse a stored source_meta value; anything unexpected becomes null. Only known keys with string values survive. */
export function parseSourceMeta(json: string | null | undefined): SourceMeta | null {
  if (!json) return null;
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    const out: SourceMeta = {};
    for (const k of [...UTM_KEYS, "referrer", "referrer_host"] as const) {
      if (typeof o[k] === "string" && o[k]) out[k] = (o[k] as string).slice(0, k === "referrer" ? REFERRER_MAX : SOURCE_VALUE_MAX);
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}
