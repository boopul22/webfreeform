import { decryptSecret, encryptSecret } from "../crypto";
import type { Env } from "../env";
import { newId, sha256Hex } from "../ids";
import { sanitiseText, sendRequest } from "./outbound";
import { randomToken, sealConfig } from "./store";

/**
 * Google OAuth for the Sheets integration (D7, T58).
 * - Scope https://www.googleapis.com/auth/drive.file only: the app sees only files the user picks with the Picker.
 * - state = 32 random bytes, stored hashed in link_codes (purpose google_oauth, 10 minutes, single use) and bound
 *   to the signed-in user; PKCE S256 verifier stored encrypted in the same row.
 * - Refresh token encrypted in integrations.config_enc; access tokens cached (encrypted) in KV for less than
 *   their lifetime; `invalid_grant` means access was revoked, so the integration is switched off.
 * Only oauth2.googleapis.com is called from the Worker; accounts.google.com is only a browser redirect.
 */

export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const STATE_TTL_MS = 10 * 60_000;

export class GoogleAuthRevoked extends Error {
  constructor() {
    super("Google access was revoked.");
  }
}

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

/** Where Google sends the browser back. On the app host, so the callback sees the dashboard session cookie. */
export function googleRedirectUri(env: Env, requestOrigin: string): string {
  const origin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : env.APP_HOST ? `https://${env.APP_HOST}` : requestOrigin;
  return `${origin}/oauth/google/callback`;
}

export async function startGoogleConnect(
  env: Env,
  o: { ownerId: string; userId: string; formId: string; redirectUri: string },
  now = Date.now(),
): Promise<{ authUrl: string }> {
  const state = randomToken(32);
  const verifier = randomToken(48);
  const sealed = await encryptSecret(env, JSON.stringify({ verifier, redirectUri: o.redirectUri }));
  await env.DB.prepare(
    `INSERT INTO link_codes (id, purpose, owner_id, user_id, form_id, data, expires_at, created_at) VALUES (?1, 'google_oauth', ?2, ?3, ?4, ?5, ?6, ?7)`,
  )
    .bind(await sha256Hex(state), o.ownerId, o.userId, o.formId, JSON.stringify({ enc: sealed }), now + STATE_TTL_MS, now)
    .run();
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: o.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: "S256",
  });
  return { authUrl: `${GOOGLE_AUTH_URL}?${q}` };
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(params: Record<string, string>, fetcher: typeof fetch) {
  const r = await sendRequest(
    GOOGLE_TOKEN_URL,
    { method: "POST", body: new URLSearchParams(params).toString(), headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" } },
    fetcher,
  );
  let data: TokenResponse = {};
  try {
    data = JSON.parse(r.body) as TokenResponse;
  } catch {
    /* not JSON */
  }
  return { r, data };
}

export type CallbackResult =
  | { ok: true; formId: string; integrationId: string }
  | { ok: false; formId: string | null; reason: "invalid_state" | "wrong_user" | "denied" | "exchange_failed" | "scope" };

/**
 * GET /oauth/google/callback. `sessionUserId` is the signed-in dashboard user (null = not signed in); it must be
 * the user who started the flow. On success a pending Sheets integration (no spreadsheet yet) is created, and the
 * dashboard opens the Picker for it.
 */
export async function completeGoogleConnect(
  env: Env,
  q: { state: string | null; code: string | null; error: string | null; sessionUserId: string | null },
  fetcher: typeof fetch = fetch,
  now = Date.now(),
): Promise<CallbackResult> {
  if (!q.state || !/^[A-Za-z0-9_-]{20,100}$/.test(q.state)) return { ok: false, formId: null, reason: "invalid_state" };
  const id = await sha256Hex(q.state);
  const row = await env.DB.prepare(
    `SELECT owner_id, user_id, form_id, data FROM link_codes WHERE id = ?1 AND purpose = 'google_oauth' AND used_at IS NULL AND expires_at > ?2`,
  )
    .bind(id, now)
    .first<{ owner_id: string; user_id: string; form_id: string | null; data: string | null }>();
  if (!row?.form_id) return { ok: false, formId: null, reason: "invalid_state" };
  // Bound to the browser session that started it (T58): a link from someone else's flow does nothing here.
  if (!q.sessionUserId || q.sessionUserId !== row.user_id) return { ok: false, formId: null, reason: "wrong_user" };
  const claimed = await env.DB.prepare(`UPDATE link_codes SET used_at = ?2 WHERE id = ?1 AND used_at IS NULL RETURNING id`).bind(id, now).first();
  if (!claimed) return { ok: false, formId: null, reason: "invalid_state" };
  if (q.error || !q.code) return { ok: false, formId: row.form_id, reason: "denied" };

  let verifier: string;
  let redirectUri: string;
  try {
    const sealed = (JSON.parse(row.data ?? "{}") as { enc?: string }).enc ?? "";
    ({ verifier, redirectUri } = JSON.parse(await decryptSecret(env, sealed)) as { verifier: string; redirectUri: string });
  } catch {
    return { ok: false, formId: row.form_id, reason: "invalid_state" };
  }
  const { data } = await tokenRequest(
    {
      grant_type: "authorization_code",
      code: q.code,
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: redirectUri,
      code_verifier: verifier,
    },
    fetcher,
  );
  if (!data.access_token || !data.refresh_token) return { ok: false, formId: row.form_id, reason: "exchange_failed" };
  if (!(data.scope ?? "").split(/\s+/).includes(GOOGLE_SCOPE)) {
    await revokeGoogleToken(data.refresh_token, fetcher);
    return { ok: false, formId: row.form_id, reason: "scope" };
  }

  // The form must still belong to the owner who started the flow.
  const form = await env.DB.prepare(`SELECT id FROM forms WHERE id = ?1 AND owner_id = ?2 AND deleted_at IS NULL`).bind(row.form_id, row.owner_id).first();
  if (!form) {
    await revokeGoogleToken(data.refresh_token, fetcher);
    return { ok: false, formId: null, reason: "invalid_state" };
  }
  const integrationId = newId("int", now);
  await env.DB.prepare(
    `INSERT INTO integrations (id, form_id, type, name, enabled, config_enc, config_public, created_at, updated_at)
     VALUES (?1, ?2, 'google_sheets', NULL, 0, ?3, ?4, ?5, ?5)`,
  )
    .bind(
      integrationId,
      row.form_id,
      await sealConfig(env, { refreshToken: data.refresh_token, spreadsheetId: null, sheetName: null }),
      JSON.stringify({ pending: "true" }),
      now,
    )
    .run();
  await cacheAccessToken(env, integrationId, data.access_token, data.expires_in ?? 3600);
  return { ok: true, formId: row.form_id, integrationId };
}

const tokenKey = (integrationId: string) => `gtok:${integrationId}`;

async function cacheAccessToken(env: Env, integrationId: string, token: string, expiresIn: number) {
  // Cache for less than the token's life (minus 5 minutes); KV needs at least 60 s.
  const ttl = Math.max(60, Math.floor(expiresIn) - 300);
  try {
    await env.CACHE.put(tokenKey(integrationId), await encryptSecret(env, token), { expirationTtl: ttl });
  } catch {
    /* a cache miss only costs one refresh */
  }
}

export async function dropAccessToken(env: Env, integrationId: string) {
  try {
    await env.CACHE.delete(tokenKey(integrationId));
  } catch {
    /* ignore */
  }
}

/** A valid access token for the integration: from KV, or refreshed. Throws GoogleAuthRevoked on invalid_grant. */
export async function getAccessToken(
  env: Env,
  integrationId: string,
  refreshToken: string,
  fetcher: typeof fetch = fetch,
  force = false,
): Promise<string> {
  if (!force) {
    const cached = await env.CACHE.get(tokenKey(integrationId));
    if (cached) {
      try {
        return await decryptSecret(env, cached);
      } catch {
        /* refresh below */
      }
    }
  }
  const { r, data } = await tokenRequest(
    { grant_type: "refresh_token", refresh_token: refreshToken, client_id: env.GOOGLE_CLIENT_ID ?? "", client_secret: env.GOOGLE_CLIENT_SECRET ?? "" },
    fetcher,
  );
  if (data.error === "invalid_grant") throw new GoogleAuthRevoked();
  if (!data.access_token) throw new Error(sanitiseText(data.error_description || data.error || r.error || "Google did not return an access token."));
  await cacheAccessToken(env, integrationId, data.access_token, data.expires_in ?? 3600);
  return data.access_token;
}

/** Best effort: tell Google we no longer need the grant (integration or account deleted). */
export async function revokeGoogleToken(token: string, fetcher: typeof fetch = fetch): Promise<void> {
  await sendRequest(
    GOOGLE_REVOKE_URL,
    { method: "POST", body: new URLSearchParams({ token }).toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } },
    fetcher,
  );
}
