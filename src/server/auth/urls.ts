import type { Env } from "../env";

/**
 * Origin of the dashboard SPA, used for Better Auth's baseURL and for links in emails.
 * Production: APP_ORIGIN (https://app.<domain>), never the request Host header (host-header poisoning, R-AUTH-7).
 * Dev (APP_ORIGIN empty): the request origin. Requests arrive through the Vite proxy with the browser's Host
 * (changeOrigin=false), so links point at the SPA (:5173), including from a phone on the LAN over plain http.
 */
export function appOrigin(env: Env, req: Request): string {
  if (env.APP_ORIGIN) return new URL(env.APP_ORIGIN).origin;
  if (env.APP_HOST) return `https://${env.APP_HOST}`;
  return new URL(req.url).origin;
}

export function siteOrigin(env: Env): string | null {
  if (env.SITE_ORIGIN) return new URL(env.SITE_ORIGIN).origin;
  if (env.SITE_HOST) return `https://${env.SITE_HOST}`;
  return null;
}

/**
 * Only same-site relative paths may be used as a post-login destination. Browsers drop tabs and newlines and
 * read "\\" as "/" when they parse a URL ("/\t/evil" becomes "//evil"), so reject control characters and
 * backslashes, then check that the parsed URL stays on this origin. Keep in step with the dashboard's safeNext.
 */
export function safeNext(next: unknown): string {
  if (typeof next !== "string") return "/";
  if (!next.startsWith("/") || next.length > 500 || /[\u0000-\u001f\u007f\\]/.test(next)) return "/";
  try {
    const base = "https://app.invalid";
    const u = new URL(next, base);
    if (u.origin !== base) return "/";
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return "/";
  }
}
