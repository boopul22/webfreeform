import type { LoginTokenInfo } from "../app/types";
import type { Env } from "../env";

/** base64url(sha256(token)) without padding: Better Auth's magic-link "hashed" storeToken. */
async function hashToken(token: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Read a magic-link token WITHOUT consuming it, so the confirm page can say "Sign in as x@y" (login CSRF
 * defence, T41). Better Auth deletes the row when the link is used, so a missing row means used or invalid.
 */
export async function peekMagicLink(env: Env, token: string): Promise<LoginTokenInfo | null> {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) return null;
  const row = await env.DB.prepare(`SELECT value, expires_at FROM verifications WHERE identifier = ?1`)
    .bind(`magic-link:${await hashToken(token)}`)
    .first<{ value: string; expires_at: string }>();
  if (!row) return null;
  let email = "";
  try {
    email = String(JSON.parse(row.value).email ?? "");
  } catch {
    return null;
  }
  const user = await env.DB.prepare(`SELECT 1 FROM users WHERE email = ?1`).bind(email.toLowerCase()).first();
  return { email, isSignup: !user, state: Date.parse(row.expires_at) < Date.now() ? "expired" : "valid" };
}
