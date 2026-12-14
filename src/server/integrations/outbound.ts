import { outboundUrlProblem } from "../app/validation";
import type { Env } from "../env";

/**
 * Outbound HTTP for integrations (R-OUT-1 to R-OUT-3, T10, T14).
 *
 * - Tenant URLs (generic webhooks) go through checkOutboundUrl(): the synchronous URL rules from validation.ts plus
 *   DNS over HTTPS A/AAAA lookups that reject any private or reserved answer. Run at save time and before each send.
 *   Defence in depth only: a Worker cannot pin the resolved IP, so DNS rebinding stays possible.
 * - Fixed provider hosts (Slack, Discord, Telegram, Google) are pinned by regex or built by us, so they skip DoH.
 * - Every request: redirect "manual" (any 3xx is a failure), 10 s timeout, at most 16 KB of the response read,
 *   a fixed header set, never the `cf` option. Only a status code and 256 sanitised characters are kept.
 */

export const OUTBOUND_TIMEOUT_MS = 10_000;
export const RESPONSE_READ_CAP = 16 * 1024;
export const ERROR_TEXT_MAX = 256;
const DOH_ENDPOINT = "https://cloudflare-dns.com/dns-query";

/** Hostnames of this installation; webhooks may never point at them (loops, bypassing our own WAF). */
export function ownHosts(env: Env): string[] {
  const out = new Set<string>();
  for (const h of [env.SITE_HOST, env.APP_HOST, env.API_HOST, env.FILES_HOST]) if (h && h.trim()) out.add(h.trim().toLowerCase());
  for (const o of [env.APP_ORIGIN, env.SITE_ORIGIN]) {
    if (!o) continue;
    try {
      out.add(new URL(o).hostname.toLowerCase());
    } catch {
      /* ignore a malformed config value */
    }
  }
  return [...out];
}

// ------------------------------------------------------------------------------------------------ IP ranges (R-OUT-2)

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

const V4_BLOCKS: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
  ["255.255.255.255", 32],
];

export function isPrivateIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true; // unparsable answers are treated as unsafe
  return V4_BLOCKS.some(([base, bits]) => {
    const b = ipv4ToInt(base)!;
    const size = 2 ** (32 - bits);
    return n >= b && n < b + size;
  });
}

/** Expand an IPv6 address (with optional embedded IPv4 tail) into 8 16-bit groups, or null. */
function ipv6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  let tail: number[] = [];
  const lastColon = s.lastIndexOf(":");
  if (s.slice(lastColon + 1).includes(".")) {
    const v4 = ipv4ToInt(s.slice(lastColon + 1));
    if (v4 === null) return null;
    tail = [Math.floor(v4 / 65536), v4 % 65536];
    s = s.slice(0, lastColon) + (s.slice(0, lastColon).endsWith(":") ? ":" : "");
    if (s.endsWith(":") && !s.endsWith("::")) s = s.slice(0, -1);
  }
  const want = 8 - tail.length;
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const parse = (part: string) => (part === "" ? [] : part.split(":").map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)));
  const head = parse(halves[0] ?? "");
  const rest = halves.length === 2 ? parse(halves[1] ?? "") : [];
  if ([...head, ...rest].some((g) => Number.isNaN(g))) return null;
  let groups: number[];
  if (halves.length === 2) {
    const fill = want - head.length - rest.length;
    if (fill < 0) return null;
    groups = [...head, ...new Array(fill).fill(0), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== want) return null;
  return [...groups, ...tail];
}

const v4FromGroups = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

export function isPrivateIPv6(ip: string): boolean {
  const g = ipv6Groups(ip);
  if (!g) return true;
  const [a = 0, b = 0] = g;
  if (g.every((x) => x === 0)) return true; // ::/128
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1/128
  // ::ffff:0:0/96 (IPv4-mapped): check the embedded IPv4 address.
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isPrivateIPv4(v4FromGroups(g[6]!, g[7]!));
  // IPv4-compatible ::a.b.c.d (deprecated): treat by the embedded address too.
  if (g.slice(0, 6).every((x) => x === 0)) return isPrivateIPv4(v4FromGroups(g[6]!, g[7]!));
  if (a === 0x64 && b === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return true; // 64:ff9b::/96 (NAT64)
  if (a === 0x100 && g.slice(1, 4).every((x) => x === 0)) return true; // 100::/64 discard
  if (a === 0x2001 && b === 0xdb8) return true; // documentation
  if (a === 0x2002) return isPrivateIPv4(v4FromGroups(b, g[2]!)); // 6to4: check the embedded IPv4
  if ((a & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((a & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((a & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  // 2001::/23 IETF protocol assignments: Teredo (2001::/32, carries an obfuscated IPv4), benchmarking, ORCHID.
  if (a === 0x2001 && b < 0x200) return true;
  // Anything outside 2000::/3 (global unicast) is reserved or special-purpose (5f00::/16 SRv6, 4000::/2, ...).
  if ((a & 0xe000) !== 0x2000) return true;
  if (a === 0x3fff && b < 0x1000) return true; // 3fff::/20 documentation (RFC 9637)
  return false;
}

// ------------------------------------------------------------------------------------------------ DNS over HTTPS

interface DohAnswer {
  type: number;
  data: string;
}

async function dohLookup(host: string, type: "A" | "AAAA", fetcher: typeof fetch): Promise<{ status: number; ips: string[] }> {
  const res = await fetcher(`${DOH_ENDPOINT}?name=${encodeURIComponent(host)}&type=${type}`, {
    headers: { Accept: "application/dns-json" },
    redirect: "manual",
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) throw new Error(`DNS lookup failed (${res.status})`);
  const body = (await res.json()) as { Status?: number; Answer?: DohAnswer[] };
  const want = type === "A" ? 1 : 28;
  return { status: body.Status ?? -1, ips: (body.Answer ?? []).filter((a) => a.type === want).map((a) => String(a.data).trim()) };
}

/**
 * R-OUT-2: resolve A and AAAA through Cloudflare DoH. Returns an error message, or null when every answer is a
 * public address. NXDOMAIN, no answers at all, or a lookup error are rejections too.
 */
export async function dnsProblem(host: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  let a: { status: number; ips: string[] };
  let aaaa: { status: number; ips: string[] };
  try {
    [a, aaaa] = await Promise.all([dohLookup(host, "A", fetcher), dohLookup(host, "AAAA", fetcher)]);
  } catch {
    return "We could not look up this hostname. Try again in a minute.";
  }
  if (a.status === 3 || aaaa.status === 3) return "This hostname does not exist.";
  const ips = [...a.ips, ...aaaa.ips];
  if (ips.length === 0) return "This hostname has no public address.";
  for (const ip of a.ips) if (isPrivateIPv4(ip)) return "This hostname points at a private or reserved address.";
  for (const ip of aaaa.ips) if (isPrivateIPv6(ip)) return "This hostname points at a private or reserved address.";
  return null;
}

/** Full check for a tenant URL (R-OUT-1 + R-OUT-2). Returns an error message or null. */
export async function checkOutboundUrl(env: Env, raw: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  const problem = outboundUrlProblem(raw, ownHosts(env));
  if (problem) return problem;
  return dnsProblem(new URL(raw.trim()).hostname.toLowerCase().replace(/\.$/, ""), fetcher);
}

// ------------------------------------------------------------------------------------------------ request

export interface OutboundResult {
  ok: boolean;
  status: number | null;
  /** Sanitised, at most 256 characters. Never contains request URLs or secrets we sent. */
  error: string | null;
  durationMs: number;
  /** First 16 KB of the body (for provider APIs that answer JSON). Not stored. */
  body: string;
  /** Seconds the receiver asked us to wait (Retry-After or a provider's retry_after). */
  retryAfter: number | null;
}

/** Strip control characters, collapse whitespace, cap at 256 characters. */
export function sanitiseText(s: string, max = ERROR_TEXT_MAX): string {
  const clean = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

async function readCapped(res: Response, cap = RESPONSE_READ_CAP): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < cap) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } catch {
    /* a broken body counts as empty */
  } finally {
    reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(Math.min(total, cap));
  let off = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, out.length - off);
    if (take <= 0) break;
    out.set(c.subarray(0, take), off);
    off += take;
  }
  return new TextDecoder().decode(out);
}

function parseRetryAfter(v: string | null): number | null {
  if (!v) return null;
  const n = Number(v);
  if (Number.isFinite(n) && n >= 0) return Math.min(43_200, Math.ceil(n));
  const t = Date.parse(v);
  return Number.isFinite(t) ? Math.max(0, Math.min(43_200, Math.ceil((t - Date.now()) / 1000))) : null;
}

/**
 * One outbound request with the R-OUT-3 rules. `url` must already be checked (or be a pinned provider URL).
 * Never throws: network errors, timeouts and 3xx become a failed result.
 */
export async function sendRequest(
  url: string,
  init: { method?: "POST" | "GET" | "PUT"; headers?: Record<string, string>; body?: string },
  fetcher: typeof fetch = fetch,
): Promise<OutboundResult> {
  const started = Date.now();
  const done = (r: Omit<OutboundResult, "durationMs">): OutboundResult => ({ ...r, durationMs: Date.now() - started });
  let res: Response;
  try {
    res = await fetcher(url, {
      method: init.method ?? "POST",
      headers: init.headers,
      body: init.body,
      redirect: "manual",
      signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    const msg = name === "TimeoutError" || name === "AbortError" ? "Timed out after 10 seconds." : "Could not connect.";
    return done({ ok: false, status: null, error: msg, body: "", retryAfter: null });
  }
  const body = await readCapped(res);
  const retryAfter = parseRetryAfter(res.headers.get("retry-after"));
  if (res.status >= 300 && res.status < 400) {
    return done({ ok: false, status: res.status, error: "The URL answered with a redirect. Redirects are not followed.", body: "", retryAfter: null });
  }
  if (res.status >= 200 && res.status < 300) return done({ ok: true, status: res.status, error: null, body, retryAfter: null });
  const text = sanitiseText(body, 4 * ERROR_TEXT_MAX);
  return done({ ok: false, status: res.status, error: sanitiseText(text ? `HTTP ${res.status}: ${text}` : `HTTP ${res.status}`), body, retryAfter });
}

// ------------------------------------------------------------------------------------------------ rate limits (T11)

export const FORM_DELIVERIES_PER_MINUTE = 60;
export const HOST_DELIVERIES_PER_MINUTE = 300;

/**
 * Per-destination-host counter across every tenant (300 a minute). KV is not atomic and allows about one write a
 * second per key, so this is a soft limit: a failed write is ignored rather than failing the delivery.
 */
export async function hostRateLimited(env: Env, host: string, now = Date.now()): Promise<boolean> {
  const key = `rl:dlvhost:${host}:${Math.floor(now / 60_000)}`;
  try {
    const n = Number((await env.CACHE.get(key)) ?? 0);
    if (n >= HOST_DELIVERIES_PER_MINUTE) return true;
    await env.CACHE.put(key, String(n + 1), { expirationTtl: 120 });
  } catch {
    /* soft limit */
  }
  return false;
}
