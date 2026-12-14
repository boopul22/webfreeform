import { createAuth } from "./auth/auth";
import { safeNext } from "./auth/urls";
import { isDev, type Env } from "./env";

/**
 * DEVELOPMENT ONLY: one-click sign-in for the owner's own devices on the local network.
 *
 * GET /api/dev-login[?email=you@example.com][&next=/forms]
 *
 * It runs the real magic-link flow server-side (request link → read it from the dev outbox → verify),
 * so the session, cookie and first-sign-in provisioning are exactly what a real sign-in produces.
 * Guarded twice: ENVIRONMENT must be "development" (never true in production builds) and the request must
 * look local (isLocalRequest). Never expose a dev server to the internet: these routes sign in as any user.
 */
export async function devLogin(req: Request, env: Env): Promise<Response> {
  if (!isDev(env)) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  if (!isLocalRequest(req)) return new Response("Dev login is only available on the local network.", { status: 403 });

  const email = (url.searchParams.get("email") ?? (await defaultEmail(env))).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return new Response("Invalid email.", { status: 400 });
  const next = safeNext(url.searchParams.get("next") ?? "/");

  // Local rate-limit counters would otherwise block repeated dev sign-ins.
  await env.DB.prepare(`DELETE FROM rate_limits`).run();

  const auth = createAuth(env, req);
  const headers = new Headers({ "content-type": "application/json", origin: url.origin });
  await auth.api.signInMagicLink({ body: { email, callbackURL: next }, headers });

  const mail = await env.DB.prepare(`SELECT text_body FROM dev_outbox WHERE to_email = ?1 ORDER BY created_at DESC LIMIT 1`)
    .bind(email)
    .first<{ text_body: string }>();
  const token = mail?.text_body.match(/[?&]token=([A-Za-z0-9_-]+)/)?.[1];
  if (!token) return new Response("Could not find the sign-in link in the dev outbox.", { status: 500 });

  const verified = await auth.api.magicLinkVerify({ query: { token, callbackURL: next }, headers, asResponse: true });
  const out = new Headers({ location: next, "cache-control": "no-store" });
  for (const cookie of verified.headers.getSetCookie()) out.append("set-cookie", cookie);
  if (!out.has("set-cookie")) return new Response("Sign-in did not return a session.", { status: 500 });
  return new Response(null, { status: 302, headers: out });
}

/** The most recently created local account, else a fixed dev address. */
async function defaultEmail(env: Env): Promise<string> {
  const row = await env.DB.prepare(`SELECT email FROM users WHERE id <> 'usr_demo' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`).first<{
    email: string;
  }>();
  return row?.email ?? "dev@webfreeform.local";
}

/**
 * A request from this machine or the LAN: the Host is private, and no proxy or tunnel reports a public client IP.
 * The Host header alone is the client's to choose, so a dev server reachable from the internet (a tunnel, or
 * `--host` on a VPS) would otherwise accept "Host: localhost" from anyone. Not a security boundary on its own:
 * a directly exposed dev server can still be lied to, which is why ENVIRONMENT gates these routes first.
 */
export function isLocalRequest(req: Request): boolean {
  if (!isPrivateHost(new URL(req.url).hostname)) return false;
  for (const name of ["cf-connecting-ip", "x-real-ip", "x-forwarded-for", "true-client-ip"]) {
    const v = req.headers.get(name);
    if (!v) continue;
    for (const ip of v.split(",")) if (!isPrivateHost(ip.trim())) return false;
  }
  return true;
}

/** localhost, loopback, RFC 1918, CGNAT/Tailscale (100.64/10), link-local and *.local names. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h === "::1") return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 127 ||
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254)
  );
}
