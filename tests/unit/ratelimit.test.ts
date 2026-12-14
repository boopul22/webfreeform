import { describe, expect, it, vi } from "vitest";
import type { Env } from "../../src/server/env";
import { allow, BLOCK_TTL_SECONDS, blockIp, clientIp, hashIp, ipBlockKey, ipStrikeKey, isIpBlocked, STRIKE_TTL_SECONDS, strikeIp } from "../../src/server/ratelimit";

function fakeKv() {
  const store = new Map<string, string>();
  const put = vi.fn(async (k: string, v: string, _o?: unknown) => void store.set(k, v));
  return { store, put, kv: { get: async (k: string) => store.get(k) ?? null, put } };
}

describe("rate limiting helpers", () => {
  it("allow(): missing binding allows, binding result is respected, errors fail open", async () => {
    expect(await allow(undefined, "k")).toBe(true);
    expect(await allow({ limit: async () => ({ success: false }) }, "k")).toBe(false);
    expect(await allow({ limit: async () => ({ success: true }) }, "k")).toBe(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await allow({ limit: async () => Promise.reject(new Error("x")) }, "k")).toBe(true);
  });

  it("blocks an IP hash in KV for an hour in production", async () => {
    const { kv, put } = fakeKv();
    const env = { CACHE: kv, ENVIRONMENT: "production" } as unknown as Env;
    expect(await isIpBlocked(env, "abc")).toBe(false);
    await blockIp(env, "abc", "rate_limit:ip");
    expect(await isIpBlocked(env, "abc")).toBe(true);
    expect(put).toHaveBeenCalledWith(ipBlockKey("abc"), "rate_limit:ip", { expirationTtl: BLOCK_TTL_SECONDS });
    expect(ipBlockKey("abc")).toBe("blk:ip:abc");
  });

  it("a first limiter trip only leaves a strike; a second one within the strike window blocks for an hour", async () => {
    const { kv, put } = fakeKv();
    const env = { CACHE: kv, ENVIRONMENT: "production" } as unknown as Env;
    expect(await strikeIp(env, "abc", "rate_limit:ip")).toBe(false);
    expect(await isIpBlocked(env, "abc")).toBe(false);
    expect(put).toHaveBeenCalledWith(ipStrikeKey("abc"), "rate_limit:ip", { expirationTtl: STRIKE_TTL_SECONDS });
    expect(await strikeIp(env, "abc", "rate_limit:ip")).toBe(true);
    expect(await isIpBlocked(env, "abc")).toBe(true);
  });

  it("hashes IPs with the secret and reads cf-connecting-ip", async () => {
    const env = { SECRET_KEY: "k".repeat(40) } as Env;
    const h = await hashIp(env, "203.0.113.9");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain("203");
    expect(clientIp(new Request("https://x.test", { headers: { "cf-connecting-ip": " 203.0.113.9 " } }))).toBe("203.0.113.9");
    expect(clientIp(new Request("https://x.test"))).toBeNull();
  });
});
