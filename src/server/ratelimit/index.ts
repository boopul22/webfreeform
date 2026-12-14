import { hmacHex } from "../crypto";
import { isDev, type Env } from "../env";

/**
 * /submit abuse controls:
 * - RL_SUBMIT_IP  (Rate Limiting binding) per hashed IP. The first trip only rejects that request and leaves a
 *   strike (STRIKE_TTL); a second trip while the strike stands writes a KV block for BLOCK_TTL. A school lab or
 *   an office behind one IP that bursts once loses a minute, not an hour; a script that keeps going is blocked.
 * - RL_SUBMIT_KEY (Rate Limiting binding) per access key. Tripping it only rejects the request.
 * - KV `blk:ip:<ip_hash>` is the Web3Forms-style one-hour block, checked before any parsing.
 * The bindings count per Cloudflare location and are approximate. That is fine for abuse control.
 */
export const BLOCK_TTL_SECONDS = 3600;
/** Short in development so the owner cannot lock their own phone out for an hour while testing. */
export const DEV_BLOCK_TTL_SECONDS = 60;

/** How long a first trip of the per-IP limiter is remembered. */
export const STRIKE_TTL_SECONDS = 600;

export const TOO_MANY = "Too many requests. Please wait a while and try again.";

export const ipBlockKey = (ipHash: string) => `blk:ip:${ipHash}`;
export const ipStrikeKey = (ipHash: string) => `strike:ip:${ipHash}`;

/** The client IP as Cloudflare reports it. Absent only in unusual local setups. */
export function clientIp(req: Request): string | null {
  return req.headers.get("cf-connecting-ip")?.trim() || null;
}

/**
 * The unit an IP limit applies to. IPv4: the address. IPv6: its /64, because one customer line or cloud VM
 * usually gets a whole /64, so keying on the full address would let a single client rotate through millions
 * of "different" IPs.
 */
export function ipSubject(ip: string): string {
  if (!ip.includes(":")) return ip;
  const addr = ip.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/.test(addr)) return addr.slice(7); // IPv4-mapped
  const [head, tail = ""] = addr.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = addr.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${groups
    .slice(0, 4)
    .map((g) => (g || "0").replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/** HMAC of the IP (IPv6: its /64) with SECRET_KEY: stable per instance, useless without the key. Stored as submissions.ip_hash. */
export function hashIp(env: Env, ip: string): Promise<string> {
  return hmacHex(env, `ip:${ipSubject(ip)}`);
}

export async function isIpBlocked(env: Env, ipHash: string): Promise<boolean> {
  return (await env.CACHE.get(ipBlockKey(ipHash))) !== null;
}

export async function blockIp(env: Env, ipHash: string, reason: string): Promise<void> {
  const ttl = isDev(env) ? DEV_BLOCK_TTL_SECONDS : BLOCK_TTL_SECONDS;
  await env.CACHE.put(ipBlockKey(ipHash), reason, { expirationTtl: ttl });
}

/**
 * The per-IP limiter tripped: the first time only leaves a strike, the second time within STRIKE_TTL blocks the
 * IP for BLOCK_TTL. Returns true when it blocked.
 */
export async function strikeIp(env: Env, ipHash: string, reason: string): Promise<boolean> {
  if ((await env.CACHE.get(ipStrikeKey(ipHash))) !== null) {
    await blockIp(env, ipHash, reason);
    return true;
  }
  await env.CACHE.put(ipStrikeKey(ipHash), reason, { expirationTtl: STRIKE_TTL_SECONDS });
  return false;
}

/** true = allowed. A missing binding allows (tests, or a self-hoster who removed it). */
export async function allow(limiter: Env["RL_SUBMIT_IP"], key: string): Promise<boolean> {
  if (!limiter) return true;
  try {
    const { success } = await limiter.limit({ key });
    return success;
  } catch (err) {
    console.error("rate limiter error", err instanceof Error ? err.message : String(err));
    return true; // fail open: the limiter is a guard, not the source of truth
  }
}
