import { subkeyHmac, type ApiKeyAuth, type AuthResult } from "../apikeys";
import { AppError } from "../app/errors";
import { API_SCOPES, featureLimits, type ApiScope } from "../app/features";
import type { ConnectedApp, ConnectRequestInfo } from "../app/types";
import { randomToken } from "../auth/tokens";
import type { Env } from "../env";
import { newId, sha256Hex } from "../ids";

/**
 * OAuth 2.1 authorization server for the remote MCP server (MCP authorization spec 2025-06-18).
 *
 * Where things live:
 *  - Issuer = the API origin (https://api.<domain>), the same origin as the MCP server. Discovery documents,
 *    client registration, /oauth/authorize, /oauth/token and /oauth/revoke are all there (src/server/oauth/routes.ts).
 *    Keeping the issuer on the API host means one public, cookie-free origin with open CORS for machines, while
 *    the app host keeps its strict same-origin rules.
 *  - The user's session cookie lives on the app host, so /oauth/authorize validates the request, stores it, and
 *    redirects the browser to the consent page https://app.<domain>/connect?request=<handle>. The consent page
 *    talks to the dashboard API (/api/app/oauth/..., same-origin JSON, CSRF guard), and approval returns the
 *    client's redirect URL with the code. Signed-out users go through the normal sign-in with ?next=.
 *
 * Grants reuse the API-key machinery: an approved connection is an api_keys row with kind 'oauth' in the user's
 * own workspace (only the owner can manage API keys, so only the owner can approve). An access token resolves to
 * an ApiKeyAuth for that row, so scopes, form limits, burst and hourly limits and last-used tracking are shared
 * with keys. Access tokens are only accepted on /mcp (their prefix is not an API key, so /v1 refuses them).
 */

export const ACCESS_TOKEN_PREFIX = "wff_oat_";
export const REFRESH_TOKEN_PREFIX = "wff_ort_";
export const ACCESS_TTL_S = 3600;
export const REFRESH_TTL_MS = 60 * 86_400_000;
export const CODE_TTL_MS = 5 * 60_000;
/** How long the consent page may stay open (time for an email sign-in link to arrive). */
export const REQUEST_TTL_MS = 30 * 60_000;
/** A rotated refresh token presented again inside this window is treated as a client race, not theft. */
export const REFRESH_REUSE_GRACE_MS = 2 * 60_000;
/** Active connections per account. */
export const MAX_GRANTS = 25;
/** KV cache of access-token lookups, like API keys (src/server/apikeys.ts AUTH_CACHE_TTL). */
const TOKEN_CACHE_TTL = 60;
const HMAC_INFO = "wff/oauth/v1";

export const OAUTH_SCOPES: readonly ApiScope[] = API_SCOPES;
/** What a client gets when it asks for nothing in particular. Keys always include submissions:read. */
/** When a client asks for nothing specific: what a coding agent needs to set up a form and read what comes in. */
export const DEFAULT_SCOPES: ApiScope[] = ["forms:read", "forms:write", "submissions:read"];

const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const hashSecret = (env: Pick<Env, "SECRET_KEY">, value: string) => subkeyHmac(env, HMAC_INFO, value);
const tokenCacheKey = (hash: string) => `oauth:at:${hash}`;

/**
 * Tokens end in an 8-character HMAC tag of their random part, so made-up tokens are refused without touching D1
 * or KV (security review: junk Bearer tokens on /mcp must not cost a read and a cache write each). Same length
 * as before: prefix + 35 random characters + 8 hex characters = prefix + 43.
 */
const TAG_INFO = "wff/oauth/token-tag/v1";
const TOKEN_BODY = /^[A-Za-z0-9_-]{35}$/;
const tokenTag = async (env: Pick<Env, "SECRET_KEY">, prefix: string, body: string) => (await subkeyHmac(env, TAG_INFO, prefix + body)).slice(0, 8);

async function mintToken(env: Pick<Env, "SECRET_KEY">, prefix: string): Promise<string> {
  const body = randomToken(26); // 26 bytes: 35 base64url characters
  return `${prefix}${body}${await tokenTag(env, prefix, body)}`;
}

/** True when `token` has our prefix, the right shape and a valid tag. CPU only. */
export async function tokenLooksIssued(env: Pick<Env, "SECRET_KEY">, prefix: string, token: string): Promise<boolean> {
  if (!token.startsWith(prefix) || token.length !== prefix.length + 43) return false;
  const body = token.slice(prefix.length, prefix.length + 35);
  const tag = token.slice(prefix.length + 35);
  if (!TOKEN_BODY.test(body)) return false;
  const want = await tokenTag(env, prefix, body);
  let diff = 0;
  for (let i = 0; i < 8; i++) diff |= want.charCodeAt(i) ^ tag.charCodeAt(i);
  return diff === 0 && tag.length === 8;
}

// ------------------------------------------------------------------------------------------------ URLs

/** Issuer and MCP origin: https://API_HOST in production, the request origin in dev and tests. */
export function issuerOrigin(env: Env, req: Request): string {
  return env.API_HOST ? `https://${env.API_HOST}` : new URL(req.url).origin;
}

/** The MCP server's canonical URI (RFC 8707 resource, token audience). */
export const mcpResource = (env: Env, req: Request) => `${issuerOrigin(env, req)}/mcp`;

export const resourceMetadataUrl = (env: Env, req: Request) => `${issuerOrigin(env, req)}/.well-known/oauth-protected-resource`;

/**
 * RFC 8707: a `resource` the client names must be this MCP server. The bare origin and a trailing slash are
 * accepted as the same server (some clients send the origin); tokens are always bound to the canonical URI.
 */
export function resourceMatches(env: Env, req: Request, given: string): boolean {
  const canon = mcpResource(env, req);
  const origin = issuerOrigin(env, req);
  return given === canon || given === `${canon}/` || given === origin || given === `${origin}/`;
}

// ------------------------------------------------------------------------------------------------ validation

/**
 * Private-use schemes: reverse-domain names (RFC 8252 §7.1, they contain a dot, e.g. com.example.app) or one of
 * these known MCP clients. An allowlist, so the consent page can't be used to launch arbitrary OS protocol
 * handlers (search-ms:, ms-officecmd:...) from our origin (security review).
 */
const APP_SCHEMES = new Set(["cursor", "vscode", "vscode-insiders", "windsurf", "claude", "zed", "kiro", "trae", "positron"]);

const isLoopbackHost = (h: string) => h === "127.0.0.1" || h === "[::1]" || h === "localhost";

/**
 * Redirect URIs a client may register: https with a host; http only on a loopback address (RFC 8252 §7.3, any
 * port); or a private-use scheme for desktop apps (cursor://, vscode://, com.example.app:/). Script-capable and
 * local-file schemes are refused, as are fragments and user info. Returns a problem, or null when fine.
 */
export function redirectUriProblem(raw: unknown, ownHosts: readonly string[] = []): string | null {
  if (typeof raw !== "string" || raw.length === 0) return "Each redirect URI must be a non-empty string.";
  if (raw.length > 2000) return "Redirect URIs can be at most 2,000 characters.";
  if (/[\u0000- \u007f\\]/.test(raw)) return "Redirect URIs must not contain spaces, control characters or backslashes.";
  if (raw.includes("#")) return "Redirect URIs must not contain a fragment.";
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "Redirect URIs must be absolute URLs.";
  }
  if (u.username || u.password) return "Redirect URIs must not contain a user name or password.";
  const scheme = u.protocol.slice(0, -1).toLowerCase();
  // Our own hosts would make "Returns to" look trustworthy and leak codes if a page there ever forwarded them.
  if ((scheme === "https" || scheme === "http") && ownHosts.includes(u.hostname.toLowerCase())) return "Redirect URIs can't point at WebfreeForm itself.";
  if (scheme === "https") return u.hostname ? null : "https redirect URIs need a host.";
  if (scheme === "http") return isLoopbackHost(u.hostname) ? null : "http redirect URIs are only allowed on 127.0.0.1, [::1] or localhost. Use https.";
  if (!/^[a-z][a-z0-9+.-]{1,63}$/.test(scheme) || !(APP_SCHEMES.has(scheme) || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(scheme))) {
    return `The ${scheme}: scheme is not allowed for redirect URIs. Use https, a loopback http address, or a reverse-domain scheme such as com.example.app.`;
  }
  return null;
}

/**
 * Exact string match against a registered URI, except that a loopback http URI may use any port (RFC 8252 §7.3:
 * native apps pick a free port at run time). Scheme, host, path and query must still match.
 */
export function redirectMatches(registered: string[], given: string): boolean {
  if (registered.includes(given)) return true;
  let g: URL;
  try {
    g = new URL(given);
  } catch {
    return false;
  }
  if (g.protocol !== "http:" || !isLoopbackHost(g.hostname) || given.includes("#")) return false;
  return registered.some((r) => {
    try {
      const u = new URL(r);
      return u.protocol === "http:" && u.hostname === g.hostname && u.pathname === g.pathname && u.search === g.search && !g.username && !g.password;
    } catch {
      return false;
    }
  });
}

/** Who the browser goes back to, for the consent page. Never the full URI (it can carry long query strings). */
export function describeRedirect(uri: string): ConnectRequestInfo["redirect"] {
  try {
    const u = new URL(uri);
    const scheme = u.protocol.slice(0, -1).toLowerCase();
    if (scheme === "https") return { kind: "web", host: u.host };
    if (scheme === "http") return { kind: "loopback", host: u.host };
    return { kind: "app", host: `${scheme}://` };
  } catch {
    return { kind: "app", host: "unknown" };
  }
}

/** Strip control and bidi characters, collapse spaces. */
export const cleanText = (s: string, max: number) =>
  s
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Known scopes from a space-separated `scope` parameter. Unknown ones (openid, profile...) are ignored. */
export function parseScopes(raw: unknown): ApiScope[] {
  if (typeof raw !== "string" || !raw.trim()) return [...DEFAULT_SCOPES];
  const asked = new Set(raw.split(/\s+/));
  const known = OAUTH_SCOPES.filter((s) => asked.has(s));
  if (known.length === 0) return [...DEFAULT_SCOPES];
  return normaliseScopes(known);
}

/** Sorted, unique, always with submissions:read (like API keys). */
export const normaliseScopes = (scopes: readonly string[]): ApiScope[] =>
  [...new Set([...scopes.filter((s): s is ApiScope => (OAUTH_SCOPES as readonly string[]).includes(s)), "submissions:read" as ApiScope])].sort();

const PKCE_RE = /^[A-Za-z0-9._~-]{43,128}$/;
export const validChallenge = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);
export const validVerifier = (s: unknown): s is string => typeof s === "string" && PKCE_RE.test(s);

/** RFC 7636 S256: base64url(sha256(verifier)), compared in constant time. */
export async function pkceMatches(verifier: string, challenge: string): Promise<boolean> {
  const digest = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier))));
  if (digest.length !== challenge.length) return false;
  let diff = 0;
  for (let i = 0; i < digest.length; i++) diff |= digest.charCodeAt(i) ^ challenge.charCodeAt(i);
  return diff === 0;
}

const HANDLE_RE = /^[A-Za-z0-9_-]{40,64}$/;
export const looksLikeHandle = (s: unknown): s is string => typeof s === "string" && HANDLE_RE.test(s);

// ------------------------------------------------------------------------------------------------ clients

export interface OAuthClient {
  id: string;
  name: string;
  redirectUris: string[];
}

export async function getClient(env: Env, id: unknown): Promise<OAuthClient | null> {
  if (typeof id !== "string" || !/^wffc_[A-Za-z0-9_-]{20,64}$/.test(id)) return null;
  const row = await env.DB.prepare(`SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?1`).bind(id).first<{ id: string; name: string; redirect_uris: string }>();
  if (!row) return null;
  let uris: string[] = [];
  try {
    const v = JSON.parse(row.redirect_uris);
    if (Array.isArray(v)) uris = v.filter((x): x is string => typeof x === "string");
  } catch {
    /* empty list: nothing matches */
  }
  return { id: row.id, name: row.name, redirectUris: uris };
}

export async function registerClient(env: Env, input: { name: string; redirectUris: string[]; clientUri: string | null; ipHash: string | null }, now = Date.now()) {
  const id = `wffc_${randomToken(24)}`;
  await env.DB.prepare(`INSERT INTO oauth_clients (id, name, redirect_uris, client_uri, ip_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`)
    .bind(id, input.name, JSON.stringify(input.redirectUris), input.clientUri, input.ipHash, now)
    .run();
  return id;
}

// ------------------------------------------------------------------------------------------------ authorization requests

export interface NewRequest {
  clientId: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  scopes: ApiScope[];
  resource: string;
}

/** Store a validated /oauth/authorize call. Returns the handle for the consent page URL (only its hash is stored). */
export async function createRequest(env: Env, r: NewRequest, now = Date.now()): Promise<string> {
  const handle = randomToken(32);
  await env.DB.prepare(
    `INSERT INTO oauth_requests (id, client_id, redirect_uri, state, code_challenge, scopes, resource, expires_at, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
  )
    .bind(await sha256Hex(handle), r.clientId, r.redirectUri, r.state, r.codeChallenge, JSON.stringify(r.scopes), r.resource, now + REQUEST_TTL_MS, now)
    .run();
  return handle;
}

interface RequestRow {
  id: string;
  client_id: string;
  redirect_uri: string;
  state: string | null;
  scopes: string;
  expires_at: number;
  decided_at: number | null;
  client_name: string | null;
}

const EXPIRED = "This sign-in request has expired or was already answered. Start again from your app.";

async function openRequest(env: Env, handle: string, now: number): Promise<RequestRow> {
  if (!looksLikeHandle(handle)) throw new AppError(404, EXPIRED);
  const row = await env.DB.prepare(
    `SELECT r.id, r.client_id, r.redirect_uri, r.state, r.scopes, r.expires_at, r.decided_at, c.name AS client_name
       FROM oauth_requests r LEFT JOIN oauth_clients c ON c.id = r.client_id
      WHERE r.id = ?1`,
  )
    .bind(await sha256Hex(handle))
    .first<RequestRow>();
  if (!row || row.client_name === null || row.decided_at !== null || row.expires_at <= now) throw new AppError(410, EXPIRED);
  return row;
}

const parseJsonList = (s: string | null): string[] => {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** What the consent page shows. The caller is the signed-in user; the connection is always for their own workspace. */
export async function describeRequest(env: Env, user: { plan: string }, workspace: string, handle: string, now = Date.now()): Promise<ConnectRequestInfo> {
  const row = await openRequest(env, handle, now);
  const api = featureLimits(user.plan).api;
  return {
    clientName: row.client_name!,
    redirect: describeRedirect(row.redirect_uri),
    requestedScopes: normaliseScopes(parseJsonList(row.scopes)),
    availableScopes: [...api.scopes],
    workspaceName: workspace,
    canApprove: api.enabled,
  };
}

function withParams(uri: string, params: Record<string, string | null>): string {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== null) u.searchParams.set(k, v);
  return u.toString();
}

/**
 * Approve: claim the request (once), create the grant in the user's own workspace and a single-use code, and
 * return the client's redirect URL. Everything happens in one D1 batch: the grant row is inserted only if this
 * call is the one that claimed the request.
 */
export async function approveRequest(
  env: Env,
  owner: { id: string; plan: string },
  handle: string,
  chosen: readonly string[],
  issuer: string,
  now = Date.now(),
): Promise<{ redirectTo: string }> {
  const row = await openRequest(env, handle, now);
  const api = featureLimits(owner.plan).api;
  if (!api.enabled) throw new AppError(403, "The API is not included in your plan.");
  const scopes = normaliseScopes(chosen).filter((s) => api.scopes.includes(s));
  const active = await env.DB.prepare(`SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ?1 AND kind = 'oauth' AND revoked_at IS NULL`)
    .bind(owner.id)
    .first<{ n: number }>();
  if ((active?.n ?? 0) >= MAX_GRANTS) throw new AppError(409, `You can connect up to ${MAX_GRANTS} apps. Disconnect one on the API keys page first.`);

  const grantId = newId("key", now);
  const code = randomToken(32);
  const codeHash = await hashSecret(env, code);
  // Never usable as an API key: the HMAC of a random value nobody ever sees.
  const placeholderHash = await hashSecret(env, `grant:${randomToken(32)}`);
  const out = await env.DB.batch([
    env.DB.prepare(
      `UPDATE oauth_requests SET decided_at = ?2, user_id = ?3, grant_id = ?4, code_hash = ?5, code_expires_at = ?6
        WHERE id = ?1 AND decided_at IS NULL AND expires_at > ?2`,
    ).bind(row.id, now, owner.id, grantId, codeHash, now + CODE_TTL_MS),
    env.DB.prepare(
      `INSERT INTO api_keys (id, user_id, name, prefix, key_hash, scopes, form_ids, created_at, kind, oauth_client_id)
       SELECT ?1, ?2, ?3, 'OAuth', ?4, ?5, NULL, ?6, 'oauth', r.client_id FROM oauth_requests r WHERE r.id = ?7 AND r.grant_id = ?1`,
    ).bind(grantId, owner.id, (row.client_name ?? "App").slice(0, 60), placeholderHash, JSON.stringify(scopes), now, row.id),
    env.DB.prepare(`UPDATE oauth_clients SET authorized_at = COALESCE(authorized_at, ?2) WHERE id = ?1`).bind(row.client_id, now),
  ]);
  if (!out[1]?.meta.changes) throw new AppError(410, EXPIRED);
  // One connection per client: approving again replaces the earlier grant of the same client.
  const { results } = await env.DB.prepare(
    `SELECT id FROM api_keys WHERE user_id = ?1 AND kind = 'oauth' AND oauth_client_id = ?2 AND revoked_at IS NULL AND id <> ?3`,
  )
    .bind(owner.id, row.client_id, grantId)
    .all<{ id: string }>();
  for (const r of results) await revokeGrant(env, r.id, now);
  return { redirectTo: withParams(row.redirect_uri, { code, state: row.state, iss: issuer }) };
}

/** Deny: answer the request once and send the browser back with access_denied. */
export async function denyRequest(env: Env, handle: string, issuer: string, now = Date.now()): Promise<{ redirectTo: string }> {
  const row = await openRequest(env, handle, now);
  const res = await env.DB.prepare(`UPDATE oauth_requests SET decided_at = ?2 WHERE id = ?1 AND decided_at IS NULL`).bind(row.id, now).run();
  if (!res.meta.changes) throw new AppError(410, EXPIRED);
  return { redirectTo: withParams(row.redirect_uri, { error: "access_denied", error_description: "The user cancelled the request.", state: row.state, iss: issuer }) };
}

// ------------------------------------------------------------------------------------------------ tokens

export class OAuthError extends Error {
  constructor(
    public error: "invalid_request" | "invalid_client" | "invalid_grant" | "unsupported_grant_type" | "invalid_target" | "invalid_scope",
    message: string,
    public status: 400 | 401 = 400,
  ) {
    super(message);
  }
}

export interface TokenSet {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

async function issueTokens(env: Env, grant: { id: string; scopes: string }, clientId: string, resource: string, now: number): Promise<TokenSet> {
  const access = await mintToken(env, ACCESS_TOKEN_PREFIX);
  const refresh = await mintToken(env, REFRESH_TOKEN_PREFIX);
  const ins = `INSERT INTO oauth_tokens (id, kind, grant_id, client_id, resource, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`;
  await env.DB.batch([
    env.DB.prepare(ins).bind(await hashSecret(env, access), "access", grant.id, clientId, resource, now + ACCESS_TTL_S * 1000, now),
    env.DB.prepare(ins).bind(await hashSecret(env, refresh), "refresh", grant.id, clientId, resource, now + REFRESH_TTL_MS, now),
  ]);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: normaliseScopes(parseJsonList(grant.scopes)).join(" ") };
}

/** The grant behind a token or code, if it is still live (not disconnected, account active). */
async function liveGrant(env: Env, grantId: string): Promise<{ id: string; scopes: string } | null> {
  return env.DB.prepare(
    `SELECT k.id, k.scopes FROM api_keys k JOIN users u ON u.id = k.user_id
      WHERE k.id = ?1 AND k.kind = 'oauth' AND k.revoked_at IS NULL AND u.deleted_at IS NULL AND COALESCE(u.status, 'active') = 'active'`,
  )
    .bind(grantId)
    .first<{ id: string; scopes: string }>();
}

/** authorization_code grant (PKCE S256 required). A code is single use; presenting a used code revokes its grant. */
export async function exchangeCode(
  env: Env,
  p: { code: unknown; clientId: unknown; redirectUri: unknown; verifier: unknown; resource: string | null },
  now = Date.now(),
): Promise<TokenSet> {
  if (typeof p.code !== "string" || p.code.length < 20 || p.code.length > 200) throw new OAuthError("invalid_request", "code is required.");
  if (typeof p.clientId !== "string") throw new OAuthError("invalid_request", "client_id is required.");
  if (typeof p.redirectUri !== "string") throw new OAuthError("invalid_request", "redirect_uri is required.");
  if (!validVerifier(p.verifier)) throw new OAuthError("invalid_request", "code_verifier is required (43 to 128 characters).");
  const codeHash = await hashSecret(env, p.code);
  const row = await env.DB.prepare(
    `UPDATE oauth_requests SET code_used_at = ?2 WHERE code_hash = ?1 AND code_used_at IS NULL
     RETURNING client_id, redirect_uri, code_challenge, resource, grant_id, code_expires_at`,
  )
    .bind(codeHash, now)
    .first<{ client_id: string; redirect_uri: string; code_challenge: string; resource: string; grant_id: string; code_expires_at: number }>();
  if (!row) {
    // Used before: someone replayed it. Revoke whatever was issued from it (OAuth 2.1 §4.1.3).
    const used = await env.DB.prepare(`SELECT grant_id FROM oauth_requests WHERE code_hash = ?1`).bind(codeHash).first<{ grant_id: string | null }>();
    if (used?.grant_id) await revokeGrant(env, used.grant_id, now);
    throw new OAuthError("invalid_grant", "This authorization code is invalid or was already used.");
  }
  if (row.code_expires_at <= now) throw new OAuthError("invalid_grant", "This authorization code has expired.");
  if (row.client_id !== p.clientId) throw new OAuthError("invalid_grant", "This code was issued to another client.");
  if (row.redirect_uri !== p.redirectUri) throw new OAuthError("invalid_grant", "redirect_uri does not match the authorization request.");
  if (p.resource !== null && p.resource !== row.resource) throw new OAuthError("invalid_target", "resource does not match the authorization request.");
  if (!(await pkceMatches(p.verifier, row.code_challenge))) throw new OAuthError("invalid_grant", "code_verifier does not match the code challenge.");
  const grant = await liveGrant(env, row.grant_id);
  if (!grant) throw new OAuthError("invalid_grant", "This connection was removed.");
  return issueTokens(env, grant, row.client_id, row.resource, now);
}

/** refresh_token grant with rotation: every refresh token works once. */
export async function exchangeRefresh(env: Env, p: { token: unknown; clientId: unknown; resource: string | null }, now = Date.now()): Promise<TokenSet> {
  if (typeof p.token !== "string" || !(await tokenLooksIssued(env, REFRESH_TOKEN_PREFIX, p.token))) {
    throw new OAuthError("invalid_grant", "Invalid refresh token.");
  }
  if (typeof p.clientId !== "string") throw new OAuthError("invalid_request", "client_id is required.");
  const hash = await hashSecret(env, p.token);
  const row = await env.DB.prepare(`SELECT kind, grant_id, client_id, resource, expires_at, used_at, revoked_at FROM oauth_tokens WHERE id = ?1`)
    .bind(hash)
    .first<{ kind: string; grant_id: string; client_id: string; resource: string; expires_at: number; used_at: number | null; revoked_at: number | null }>();
  if (!row || row.kind !== "refresh" || row.client_id !== p.clientId) throw new OAuthError("invalid_grant", "Invalid refresh token.");
  if (row.used_at !== null) {
    // Reuse of a rotated token. Within a short window it is most likely two client processes refreshing at once;
    // after that, assume the token was stolen and end the whole connection (OAuth 2.1 §4.3.1).
    if (now - row.used_at > REFRESH_REUSE_GRACE_MS) await revokeGrant(env, row.grant_id, now);
    throw new OAuthError("invalid_grant", "This refresh token was already used.");
  }
  if (row.revoked_at !== null || row.expires_at <= now) throw new OAuthError("invalid_grant", "This refresh token has expired or was revoked.");
  if (p.resource !== null && p.resource !== row.resource) throw new OAuthError("invalid_target", "resource does not match this connection.");
  const claimed = await env.DB.prepare(`UPDATE oauth_tokens SET used_at = ?2 WHERE id = ?1 AND used_at IS NULL AND revoked_at IS NULL`).bind(hash, now).run();
  if (!claimed.meta.changes) throw new OAuthError("invalid_grant", "This refresh token was already used.");
  const grant = await liveGrant(env, row.grant_id);
  if (!grant) throw new OAuthError("invalid_grant", "This connection was removed.");
  return issueTokens(env, grant, row.client_id, row.resource, now);
}

/** RFC 7009. A refresh token ends the whole connection; an access token only itself. Unknown tokens are ignored. */
export async function revokeToken(env: Env, token: unknown, clientId: unknown, now = Date.now()): Promise<void> {
  if (typeof token !== "string" || token.length > 200) return;
  if (!(await tokenLooksIssued(env, ACCESS_TOKEN_PREFIX, token)) && !(await tokenLooksIssued(env, REFRESH_TOKEN_PREFIX, token))) return;
  const hash = await hashSecret(env, token);
  const row = await env.DB.prepare(`SELECT kind, grant_id, client_id FROM oauth_tokens WHERE id = ?1`).bind(hash).first<{ kind: string; grant_id: string; client_id: string }>();
  if (!row || (typeof clientId === "string" && clientId !== row.client_id)) return;
  if (row.kind === "refresh") return revokeGrant(env, row.grant_id, now);
  await env.DB.prepare(`UPDATE oauth_tokens SET revoked_at = ?2 WHERE id = ?1 AND revoked_at IS NULL`).bind(hash, now).run();
  await env.CACHE.delete(tokenCacheKey(hash)).catch(() => {});
}

/** End a connection: the grant and every token issued under it, including cached access-token lookups. */
export async function revokeGrant(env: Env, grantId: string, now = Date.now()): Promise<void> {
  await env.DB.prepare(`UPDATE api_keys SET revoked_at = ?2 WHERE id = ?1 AND kind = 'oauth' AND revoked_at IS NULL`).bind(grantId, now).run();
  const { results } = await env.DB.prepare(`UPDATE oauth_tokens SET revoked_at = ?2 WHERE grant_id = ?1 AND revoked_at IS NULL RETURNING id, kind`)
    .bind(grantId, now)
    .all<{ id: string; kind: string }>();
  await Promise.all(results.filter((r) => r.kind === "access").map((r) => env.CACHE.delete(tokenCacheKey(r.id)).catch(() => {})));
}

// ------------------------------------------------------------------------------------------------ /mcp auth

/**
 * Resolve an access token to the same ApiKeyAuth an API key gives (id = the grant). The token must be live, its
 * audience must be this MCP server, and the grant and account must be active. KV caches lookups for 60 s;
 * disconnecting deletes the cached entries, so a revoked connection stops at once.
 */
export async function authenticateAccessToken(env: Env, token: string, resource: string, now = Date.now()): Promise<AuthResult> {
  if (!(await tokenLooksIssued(env, ACCESS_TOKEN_PREFIX, token))) return { ok: false, reason: "invalid" };
  const hash = await hashSecret(env, token);
  let cached: (ApiKeyAuth & { resource: string }) | 0 | null = null;
  try {
    cached = await env.CACHE.get<(ApiKeyAuth & { resource: string }) | 0>(tokenCacheKey(hash), "json");
  } catch {
    cached = null;
  }
  if (cached === 0) return { ok: false, reason: "invalid" };
  if (!cached) {
    const row = await env.DB.prepare(
      `SELECT t.grant_id, t.resource, t.expires_at, k.user_id, k.scopes, k.form_ids, COALESCE(u.plan, 'free') AS plan
         FROM oauth_tokens t JOIN api_keys k ON k.id = t.grant_id JOIN users u ON u.id = k.user_id
        WHERE t.id = ?1 AND t.kind = 'access' AND t.revoked_at IS NULL AND k.kind = 'oauth' AND k.revoked_at IS NULL
          AND u.deleted_at IS NULL AND COALESCE(u.status, 'active') = 'active'`,
    )
      .bind(hash)
      .first<{ grant_id: string; resource: string; expires_at: number; user_id: string; scopes: string; form_ids: string | null; plan: string }>();
    if (!row) {
      await env.CACHE.put(tokenCacheKey(hash), "0", { expirationTtl: TOKEN_CACHE_TTL }).catch(() => {});
      return { ok: false, reason: "invalid" };
    }
    cached = {
      id: row.grant_id,
      ownerId: row.user_id,
      plan: row.plan,
      scopes: parseJsonList(row.scopes) as ApiScope[],
      formIds: row.form_ids === null ? null : parseJsonList(row.form_ids),
      expiresAt: row.expires_at,
      resource: row.resource,
    };
    await env.CACHE.put(tokenCacheKey(hash), JSON.stringify(cached), { expirationTtl: TOKEN_CACHE_TTL }).catch(() => {});
  }
  if (cached.expiresAt !== null && cached.expiresAt <= now) return { ok: false, reason: "expired" };
  if (cached.resource !== resource) return { ok: false, reason: "invalid" };
  const { resource: _r, ...key } = cached;
  return { ok: true, key };
}

// ------------------------------------------------------------------------------------------------ dashboard

export async function listConnectedApps(env: Env, ownerId: string): Promise<ConnectedApp[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, name, scopes, last_used_at, created_at FROM api_keys
      WHERE user_id = ?1 AND kind = 'oauth' AND revoked_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 100`,
  )
    .bind(ownerId)
    .all<{ id: string; name: string; scopes: string; last_used_at: number | null; created_at: number }>();
  return results.map((r) => ({ id: r.id, name: r.name, scopes: normaliseScopes(parseJsonList(r.scopes)), lastUsedAt: r.last_used_at, createdAt: r.created_at }));
}

/** Disconnect one of the owner's apps. Other owners' ids are "not found". */
export async function disconnectApp(env: Env, ownerId: string, id: string, now = Date.now()): Promise<void> {
  const row = await env.DB.prepare(`SELECT id FROM api_keys WHERE id = ?1 AND user_id = ?2 AND kind = 'oauth' AND revoked_at IS NULL`).bind(id, ownerId).first();
  if (!row) throw new AppError(404, "Connected app not found.");
  await revokeGrant(env, id, now);
}

// ------------------------------------------------------------------------------------------------ housekeeping

/** Cron: drop finished requests and dead tokens, end connections with no usable refresh token, forget unused clients. */
export async function oauthHousekeeping(env: Env, now = Date.now()): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM oauth_requests WHERE expires_at < ?1`).bind(now - 86_400_000),
    env.DB.prepare(
      `UPDATE api_keys SET revoked_at = ?1
        WHERE kind = 'oauth' AND revoked_at IS NULL AND created_at < ?2
          AND NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.grant_id = api_keys.id AND t.kind = 'refresh' AND t.revoked_at IS NULL
                            AND ((t.used_at IS NULL AND t.expires_at > ?1) OR t.used_at > ?3))`,
    ).bind(now, now - 86_400_000, now - 10 * 60_000), // ?3: a rotation in progress keeps its grant
    env.DB.prepare(`DELETE FROM oauth_tokens WHERE expires_at < ?1`).bind(now - 86_400_000),
    env.DB.prepare(`DELETE FROM oauth_clients WHERE authorized_at IS NULL AND created_at < ?1`).bind(now - 7 * 86_400_000),
  ]);
}
