import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { appOrigin, siteOrigin } from "../auth/urls";
import type { Env } from "../env";
import { escHtml, htmlResponse, simplePage } from "../htmlPage";
import { readCappedText } from "../parse";
import { clientIp, hashIp } from "../ratelimit";
import {
  cleanText,
  createRequest,
  exchangeCode,
  exchangeRefresh,
  getClient,
  issuerOrigin,
  mcpResource,
  OAUTH_SCOPES,
  OAuthError,
  parseScopes,
  redirectMatches,
  redirectUriProblem,
  registerClient,
  resourceMatches,
  revokeToken,
  validChallenge,
} from "./core";

/**
 * Public OAuth endpoints on the API host (see core.ts for the design). Mounted at the root in src/worker.ts:
 *   GET  /.well-known/oauth-protected-resource[/mcp]    RFC 9728
 *   GET  /.well-known/oauth-authorization-server[/mcp]  RFC 8414
 *   POST /oauth/register                                RFC 7591 (public clients)
 *   GET  /oauth/authorize                               validates, then redirects to the consent page on the app host
 *   POST /oauth/token                                   authorization_code (PKCE S256) and refresh_token
 *   POST /oauth/revoke                                  RFC 7009
 * No cookies are read anywhere here.
 */

type OEnv = { Bindings: Env };
type OContext = Context<OEnv>;

/** Client registrations per IP per hour. */
export const REGISTER_PER_HOUR = 20;
/** Authorization requests per IP per hour (each one stores a row until it expires). */
export const AUTHORIZE_PER_HOUR = 120;
const MAX_REGISTER_BYTES = 16_000;

const json = (c: OContext, body: unknown, status: 200 | 201 | 400 | 401 | 413 | 415 | 429 = 200) => {
  c.header("Cache-Control", "no-store");
  c.header("Pragma", "no-cache");
  return c.json(body, status);
};

const oauthError = (c: OContext, error: string, description: string, status: 400 | 401 | 413 | 415 | 429 = 400) =>
  json(c, { error, error_description: description }, status);

function protectedResource(c: OContext) {
  const issuer = issuerOrigin(c.env, c.req.raw);
  const site = siteOrigin(c.env);
  return {
    resource: mcpResource(c.env, c.req.raw),
    authorization_servers: [issuer],
    scopes_supported: OAUTH_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: c.env.APP_NAME || "WebfreeForm",
    ...(site ? { resource_documentation: `${site}/docs/reference/mcp-server` } : {}),
  };
}

function authorizationServer(c: OContext) {
  const issuer = issuerOrigin(c.env, c.req.raw);
  const site = siteOrigin(c.env);
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
    scopes_supported: OAUTH_SCOPES,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    authorization_response_iss_parameter_supported: true,
    ...(site ? { service_documentation: `${site}/docs/reference/mcp-server` } : {}),
  };
}

/** Form or JSON body as a flat string map (token and revocation requests are form-encoded by the spec). */
async function readParams(c: OContext): Promise<Record<string, string> | null> {
  const type = (c.req.header("content-type") ?? "").toLowerCase();
  const text = await readCappedText(c.req.raw, MAX_REGISTER_BYTES);
  if (text === null) return null;
  if (type.includes("application/json")) {
    try {
      const v = JSON.parse(text);
      if (!v || typeof v !== "object" || Array.isArray(v)) return null;
      return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === "string")) as Record<string, string>;
    } catch {
      return null;
    }
  }
  return Object.fromEntries(new URLSearchParams(text));
}

/** client_id from the body, or from HTTP Basic (clients that send an empty secret that way). */
function clientIdOf(c: OContext, p: Record<string, string>): string | undefined {
  if (p.client_id) return p.client_id;
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(c.req.header("authorization") ?? "");
  if (!m) return undefined;
  try {
    const id = atob(m[1]!).split(":")[0];
    return id ? decodeURIComponent(id) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Per-IP hourly counter in KV (approximate across locations, which is fine for abuse control). Sets Retry-After
 * when the limit is reached.
 */
async function hourlyLimit(c: OContext, name: string, max: number, now: number): Promise<{ ok: boolean; ipHash: string | null }> {
  const ip = clientIp(c.req.raw);
  const ipHash = ip ? await hashIp(c.env, ip) : null;
  const key = `oauth:${name}:${ipHash ?? "none"}:${Math.floor(now / 3_600_000)}`;
  const used = Number(await c.env.CACHE.get(key).catch(() => null)) || 0;
  if (used >= max) {
    c.header("Retry-After", String(Math.ceil((3_600_000 - (now % 3_600_000)) / 1000)));
    return { ok: false, ipHash };
  }
  await c.env.CACHE.put(key, String(used + 1), { expirationTtl: 2 * 3600 }).catch(() => {});
  return { ok: true, ipHash };
}

function errorPage(c: OContext, heading: string, message: string, status: 400 | 429 = 400) {
  const html = simplePage({
    title: heading,
    heading,
    bodyHtml: `<p>${escHtml(message)}</p><p class="muted">Close this window and try connecting again from your app.</p>`,
    appName: c.env.APP_NAME || "WebfreeForm",
  });
  return htmlResponse(html, status);
}

export const oauthRoutes = new Hono<OEnv>();

// Machines call these from anywhere (browser-based MCP clients included). No credentials are ever involved.
const openCors = cors({ origin: "*", allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["Content-Type", "Accept", "Authorization", "MCP-Protocol-Version"], maxAge: 86400 });
oauthRoutes.use("/.well-known/*", openCors);
oauthRoutes.use("/oauth/register", openCors);
oauthRoutes.use("/oauth/token", openCors);
oauthRoutes.use("/oauth/revoke", openCors);

for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
  oauthRoutes.get(path, (c) => {
    c.header("Cache-Control", "public, max-age=3600");
    return c.json(protectedResource(c));
  });
}
for (const path of ["/.well-known/oauth-authorization-server", "/.well-known/oauth-authorization-server/mcp"]) {
  oauthRoutes.get(path, (c) => {
    c.header("Cache-Control", "public, max-age=3600");
    return c.json(authorizationServer(c));
  });
}

// ---------------------------------------------------------------- RFC 7591 dynamic client registration
oauthRoutes.post("/oauth/register", async (c) => {
  const now = Date.now();
  const { ok, ipHash } = await hourlyLimit(c, "reg", REGISTER_PER_HOUR, now);
  if (!ok) return oauthError(c, "too_many_requests", "Too many client registrations from this address. Try again later.", 429);

  if (!(c.req.header("content-type") ?? "").toLowerCase().includes("application/json")) {
    return oauthError(c, "invalid_client_metadata", "Send the client metadata as JSON.", 415);
  }
  const text = await readCappedText(c.req.raw, MAX_REGISTER_BYTES);
  if (text === null) return oauthError(c, "invalid_client_metadata", "Client metadata is too large.", 413);
  let meta: Record<string, unknown>;
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
    meta = v as Record<string, unknown>;
  } catch {
    return oauthError(c, "invalid_client_metadata", "The body is not a JSON object.");
  }

  const uris = meta.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10) {
    return oauthError(c, "invalid_redirect_uri", "redirect_uris must list 1 to 10 redirect URIs.");
  }
  for (const u of uris) {
    const ownHosts = [c.env.APP_HOST, c.env.API_HOST, c.env.SITE_HOST].filter((h): h is string => !!h).map((h) => h.toLowerCase());
    const problem = redirectUriProblem(u, ownHosts);
    if (problem) return oauthError(c, "invalid_redirect_uri", problem);
  }
  const grantTypes = meta.grant_types;
  if (grantTypes !== undefined && (!Array.isArray(grantTypes) || !grantTypes.includes("authorization_code"))) {
    return oauthError(c, "invalid_client_metadata", "grant_types must include authorization_code.");
  }
  const responseTypes = meta.response_types;
  if (responseTypes !== undefined && (!Array.isArray(responseTypes) || !responseTypes.includes("code"))) {
    return oauthError(c, "invalid_client_metadata", "response_types must include code.");
  }
  // Every client is public (no secret, PKCE required). A client that asked for a secret method is told "none"
  // in the response, as RFC 7591 §3.2.1 allows.
  const name = cleanText(typeof meta.client_name === "string" ? meta.client_name : "", 80) || "Unnamed app";
  // Apps name themselves, and clients put our server name in theirs ("Claude Code (webfreeform)"), so names
  // aren't filtered. The consent page labels every app as unverified and shows where access goes instead.
  let clientUri: string | null = null;
  if (typeof meta.client_uri === "string" && meta.client_uri.length <= 500) {
    try {
      if (new URL(meta.client_uri).protocol === "https:") clientUri = meta.client_uri;
    } catch {
      /* ignored: optional and never shown as trusted */
    }
  }
  const redirectUris = [...new Set(uris as string[])];
  const id = await registerClient(c.env, { name, redirectUris, clientUri, ipHash }, now);
  return json(
    c,
    {
      client_id: id,
      client_id_issued_at: Math.floor(now / 1000),
      client_name: name,
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: OAUTH_SCOPES.join(" "),
    },
    201,
  );
});

// ---------------------------------------------------------------- authorization endpoint
oauthRoutes.get("/oauth/authorize", async (c) => {
  const q = c.req.query();
  if (!(await hourlyLimit(c, "authz", AUTHORIZE_PER_HOUR, Date.now())).ok) {
    return errorPage(c, "Too many requests", "Too many sign-in requests from this address. Wait a while and try again.", 429);
  }
  const client = await getClient(c.env, q.client_id);
  if (!client) return errorPage(c, "Unknown app", "This app is not registered with us, or its registration has expired.");
  // redirect_uri is required (OAuth 2.1), so the token request can always be checked against it.
  const redirectUri = q.redirect_uri;
  if (!redirectUri || !redirectMatches(client.redirectUris, redirectUri)) {
    return errorPage(c, "Redirect address does not match", "The app asked to return to an address it did not register.");
  }
  // From here on the redirect URI is the client's own, but anyone can register a client, so parameter errors are
  // shown here instead of being sent to it: an unauthenticated redirect from our domain would be an open
  // redirector (RFC 9700 §4.11). Only a user's own decision on the consent page sends the browser back.
  if (q.response_type !== "code") return errorPage(c, "Unsupported request", "Only response_type=code is supported.");
  if (q.code_challenge_method !== "S256" || !validChallenge(q.code_challenge)) {
    return errorPage(c, "Unsupported request", "PKCE with code_challenge_method=S256 is required.");
  }
  if (q.resource !== undefined && !resourceMatches(c.env, c.req.raw, q.resource)) {
    return errorPage(c, "Unknown resource", "The app asked for access to a server other than this one.");
  }
  if (q.state !== undefined && q.state.length > 2000) return errorPage(c, "Unsupported request", "The state parameter is too long.");

  const handle = await createRequest(c.env, {
    clientId: client.id,
    redirectUri,
    state: q.state ?? null,
    codeChallenge: q.code_challenge!,
    scopes: parseScopes(q.scope),
    resource: mcpResource(c.env, c.req.raw),
  });
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "no-referrer");
  return c.redirect(`${appOrigin(c.env, c.req.raw)}/connect?request=${encodeURIComponent(handle)}`, 302);
});

// ---------------------------------------------------------------- token endpoint
oauthRoutes.post("/oauth/token", async (c) => {
  const p = await readParams(c);
  if (!p) return oauthError(c, "invalid_request", "Send the parameters as application/x-www-form-urlencoded.");
  const clientId = clientIdOf(c, p);
  const client = await getClient(c.env, clientId);
  if (!client) return oauthError(c, "invalid_client", "Unknown client_id.", 401);
  const resource = p.resource ?? null;
  if (resource !== null && !resourceMatches(c.env, c.req.raw, resource)) return oauthError(c, "invalid_target", "Unknown resource.");
  const canon = resource === null ? null : mcpResource(c.env, c.req.raw);
  try {
    if (p.grant_type === "authorization_code") {
      return json(c, await exchangeCode(c.env, { code: p.code, clientId: client.id, redirectUri: p.redirect_uri, verifier: p.code_verifier, resource: canon }));
    }
    if (p.grant_type === "refresh_token") {
      return json(c, await exchangeRefresh(c.env, { token: p.refresh_token, clientId: client.id, resource: canon }));
    }
    return oauthError(c, "unsupported_grant_type", "Use authorization_code or refresh_token.");
  } catch (err) {
    if (err instanceof OAuthError) return oauthError(c, err.error, err.message, err.status);
    throw err;
  }
});

// ---------------------------------------------------------------- RFC 7009 revocation
oauthRoutes.post("/oauth/revoke", async (c) => {
  const p = await readParams(c);
  if (!p) return oauthError(c, "invalid_request", "Send the parameters as application/x-www-form-urlencoded.");
  await revokeToken(c.env, p.token, clientIdOf(c, p));
  return json(c, {});
});

oauthRoutes.onError((err, c) => {
  console.error("oauth error", err instanceof Error ? err.message : String(err));
  c.header("Cache-Control", "no-store");
  return c.json({ error: "server_error", error_description: "Something went wrong on our side. Please try again." }, 500);
});
