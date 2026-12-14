import type { MiddlewareHandler } from "hono";
import { authenticateKey, keysInQuery, revokeLeakedKey, touchApiKey } from "../apikeys";
import { featureLimits } from "../app/features";
import { ACCESS_TOKEN_PREFIX, authenticateAccessToken, mcpResource } from "../oauth/core";
import { allow, clientIp, hashIp } from "../ratelimit";
import { later, v1Error, type V1Env } from "./http";

/**
 * /v1 authentication and rate limits (T44, R-AUTH-8).
 *  1. A key anywhere in the query string is revoked on the spot and the request gets 401, even if the header
 *     also carries a valid key: the URL has already leaked into logs and history.
 *  2. `Authorization: Bearer <key>` is the only accepted credential. Cookies are never read.
 *  3. The key's plan must include the API (features.ts `api`).
 *  4. Burst limit per key (RL_API_KEY binding, 50 per 10 s in production), then the hourly limit per key
 *     (KV counter `api:h:<key_id>:<hour>`). Both answer 429 with Retry-After.
 *  5. /mcp only (requireMcpAuth): an OAuth access token (wff_oat_...) is accepted too. It resolves to its grant,
 *     an api_keys row, so steps 3 and 4, scopes and form limits apply to it exactly as to a key. /v1 never
 *     accepts access tokens.
 */

const HOUR_MS = 3_600_000;
const BURST_WINDOW_S = 10;

export const hourKey = (keyId: string, now: number) => `api:h:${keyId}:${Math.floor(now / HOUR_MS)}`;

const apiAuth = (opts: { oauth: boolean }): MiddlewareHandler<V1Env> => async (c, next) => {
  const now = Date.now();
  const url = new URL(c.req.url);

  const leaked = keysInQuery(url.search);
  if (leaked.length > 0) {
    await Promise.all(leaked.map((k) => revokeLeakedKey(c.env, k, now)));
    throw v1Error(
      401,
      "unauthorized",
      "This API key was sent in the URL, so it has been revoked. Create a new key and send it in the Authorization header.",
    );
  }

  const header = c.req.header("authorization") ?? "";
  const m = /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(header);
  if (!m) {
    throw v1Error(
      401,
      "unauthorized",
      opts.oauth
        ? "Sign in with OAuth, or send an API key in the Authorization header: Bearer wff_live_..."
        : "Send your API key in the Authorization header: Bearer wff_live_...",
    );
  }
  const token = m[1]!;
  const isOAuth = opts.oauth && token.startsWith(ACCESS_TOKEN_PREFIX);
  const auth = isOAuth ? await authenticateAccessToken(c.env, token, mcpResource(c.env, c.req.raw), now) : await authenticateKey(c.env, token, now);
  if (!auth.ok) {
    if (isOAuth) throw v1Error(401, "unauthorized", auth.reason === "expired" ? "This access token has expired. Refresh it." : "Invalid or revoked access token.");
    throw v1Error(
      401,
      "unauthorized",
      auth.reason === "expired" ? "This API key has expired. Create a new one in the dashboard." : "Invalid or revoked API key.",
    );
  }
  const key = auth.key;
  const limits = featureLimits(key.plan).api;
  if (!limits.enabled) throw v1Error(403, "forbidden", "The API is not included in this account's plan.");

  // Burst window (binding counts per Cloudflare location; approximate by design).
  if (!(await allow(c.env.RL_API_KEY, key.id))) {
    throw v1Error(429, "rate_limit_exceeded", "Too many requests. Slow down and try again in a few seconds.", BURST_WINDOW_S);
  }
  // Hourly budget. KV is eventually consistent, so a burst across locations can overshoot slightly.
  const hk = hourKey(key.id, now);
  const used = Number(await c.env.CACHE.get(hk).catch(() => null)) || 0;
  const resetIn = Math.ceil((HOUR_MS - (now % HOUR_MS)) / 1000);
  if (used >= limits.requestsPerHour) {
    throw v1Error(429, "rate_limit_exceeded", `This ${isOAuth ? "connection" : "key"} has used its ${limits.requestsPerHour} requests for this hour.`, resetIn);
  }
  later(c, c.env.CACHE.put(hk, String(used + 1), { expirationTtl: 2 * 3600 }));
  c.header("X-RateLimit-Limit", String(limits.requestsPerHour));
  c.header("X-RateLimit-Remaining", String(Math.max(0, limits.requestsPerHour - used - 1)));
  c.header("X-RateLimit-Reset", String(resetIn));

  const ip = clientIp(c.req.raw);
  const ipHash = ip ? await hashIp(c.env, ip) : null;
  c.set("apiKey", key);
  c.set("ipHash", ipHash);
  later(c, touchApiKey(c.env, key.id, ipHash, now));
  await next();
};

/** /v1: API keys only. */
export const requireApiKey = apiAuth({ oauth: false });
/** /mcp: API keys or OAuth access tokens. */
export const requireMcpAuth = apiAuth({ oauth: true });
