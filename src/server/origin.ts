/**
 * Pure helpers for the submitting site's origin: allowed-domain checks and the redirect rule.
 * No bindings, so they are unit-tested directly.
 */

/** Hosts that are always allowed so owners can test locally, whatever allowed_domains says. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Host name (no port, lower case) of an Origin or Referer header value, or null if it is not an http(s) URL. */
export function hostOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Parse forms.allowed_domains. Accepts a JSON array (the schema's format) or a comma/newline separated list.
 * Entries are normalised to bare lower-case host patterns; schemes, paths and ports are dropped.
 * Returns null when the list is empty, which means "any origin".
 */
export function parseAllowedDomains(raw: unknown): string[] | null {
  if (raw === null || raw === undefined || raw === "") return null;
  let items: unknown[];
  if (Array.isArray(raw)) items = raw;
  else if (typeof raw === "string") {
    const s = raw.trim();
    if (s.startsWith("[")) {
      try {
        const parsed = JSON.parse(s);
        items = Array.isArray(parsed) ? parsed : [];
      } catch {
        items = s.split(/[,\n]/);
      }
    } else items = s.split(/[,\n]/);
  } else return null;

  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    let d = item.trim().toLowerCase();
    if (!d) continue;
    d = d.replace(/^[a-z][a-z0-9+.-]*:\/\//, ""); // scheme
    d = d.split("/")[0]; // path
    d = d.replace(/:\d+$/, ""); // port
    d = d.replace(/\.$/, ""); // trailing dot
    if (d && !out.includes(d)) out.push(d);
  }
  return out.length ? out : null;
}

/**
 * Does `host` match one pattern?
 * - `example.com` matches example.com and www.example.com
 * - `*.example.com` matches example.com and any subdomain of it
 */
export function hostMatches(host: string, pattern: string): boolean {
  const h = host.toLowerCase();
  const p = pattern.toLowerCase();
  if (p.startsWith("*.")) {
    const base = p.slice(2);
    return h === base || h.endsWith(`.${base}`);
  }
  return h === p || h === `www.${p}`;
}

export const isLocalHost = (host: string) => LOCAL_HOSTS.has(host) || host.endsWith(".localhost");

export type OriginDecision = { ok: true } | { ok: false; reason: "no_origin" | "not_allowed" };

/**
 * Decide whether a submission from `origin` (Origin header, else Referer) may use a form.
 * - No allow-list: every origin, and server-side posts with no origin, are accepted (current behaviour).
 * - With an allow-list: localhost and our own dashboard host are always accepted; a missing origin is accepted only if allowServerSide.
 */
export function checkOrigin(
  origin: string | null | undefined,
  allowed: string[] | null,
  allowServerSide = false,
  /** Our own dashboard host: its "Send test submission" button must work whatever the owner's allow-list says. */
  dashboardHost: string | null = null,
): OriginDecision {
  if (!allowed || allowed.length === 0) return { ok: true };
  const host = hostOf(origin);
  if (!host) return allowServerSide ? { ok: true } : { ok: false, reason: "no_origin" };
  if (isLocalHost(host) || (dashboardHost && host === dashboardHost.toLowerCase())) return { ok: true };
  return allowed.some((p) => hostMatches(host, p)) ? { ok: true } : { ok: false, reason: "not_allowed" };
}

/**
 * Where to send a browser after an HTML form post (303).
 * Free-plan rule: a per-submission `redirect` field is honoured only if it is http(s) and on the submitting site's host.
 * Otherwise the form's saved redirect, otherwise our /thanks page.
 */
export function pickRedirect(opts: {
  requested: string | undefined;
  origin: string | null | undefined;
  formRedirect: string | null;
  requestUrl: string;
}): string {
  const { requested, origin, formRedirect, requestUrl } = opts;
  if (requested && origin) {
    try {
      const r = new URL(requested);
      if ((r.protocol === "https:" || r.protocol === "http:") && r.host === new URL(origin).host) return r.toString();
    } catch {
      /* fall through to defaults */
    }
  }
  if (formRedirect) return formRedirect;
  return new URL("/thanks", requestUrl).toString();
}
