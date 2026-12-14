import { describe, expect, it, vi } from "vitest";
import { CAPTCHA_FAILED, CAPTCHA_MISCONFIGURED, captchaHostOk, tokenFor, toProvider, verifyCaptcha } from "../../src/server/captcha";
import { HCAPTCHA_VERIFY_URL, verifyHcaptcha } from "../../src/server/captcha/hcaptcha";
import { RECAPTCHA_VERIFY_URL, verifyRecaptcha } from "../../src/server/captcha/recaptcha";
import { TURNSTILE_VERIFY_URL, verifyTurnstile } from "../../src/server/captcha/turnstile";
import { encryptSecret } from "../../src/server/crypto";
import type { Env } from "../../src/server/env";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const mockFetch = (res: Response | Error) =>
  vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
    if (res instanceof Error) throw res;
    return res;
  });
const sentBody = (f: ReturnType<typeof mockFetch>) => new URLSearchParams(String(f.mock.calls[0][1]?.body));

describe("provider modules", () => {
  it("turnstile: posts secret, token, ip and idempotency key", async () => {
    const f = mockFetch(json({ success: true }));
    expect(await verifyTurnstile({ secret: "s", token: "t", remoteIp: "1.2.3.4", idempotencyKey: "k", fetcher: f })).toEqual({ ok: true });
    expect(f.mock.calls[0][0]).toBe(TURNSTILE_VERIFY_URL);
    expect(Object.fromEntries(sentBody(f))).toEqual({ secret: "s", response: "t", remoteip: "1.2.3.4", idempotency_key: "k" });
  });
  it("turnstile: invalid token", async () => {
    const f = mockFetch(json({ success: false, "error-codes": ["invalid-input-response"] }));
    expect(await verifyTurnstile({ secret: "s", token: "t", fetcher: f })).toEqual({
      ok: false,
      reason: "invalid",
      codes: ["invalid-input-response"],
    });
  });
  it("hcaptcha: success and URL", async () => {
    const f = mockFetch(json({ success: true }));
    expect((await verifyHcaptcha({ secret: "s", token: "t", fetcher: f })).ok).toBe(true);
    expect(f.mock.calls[0][0]).toBe(HCAPTCHA_VERIFY_URL);
  });
  it("recaptcha: enforces the v3 score", async () => {
    const low = mockFetch(json({ success: true, score: 0.2 }));
    expect(await verifyRecaptcha({ secret: "s", token: "t", minScore: 0.5, fetcher: low })).toMatchObject({ ok: false, reason: "invalid" });
    const high = mockFetch(json({ success: true, score: 0.9 }));
    expect(await verifyRecaptcha({ secret: "s", token: "t", minScore: 0.5, fetcher: high })).toEqual({ ok: true, score: 0.9 });
    expect(high.mock.calls[0][0]).toBe(RECAPTCHA_VERIFY_URL);
    const v2 = mockFetch(json({ success: true }));
    expect(await verifyRecaptcha({ secret: "s", token: "t", fetcher: v2 })).toEqual({ ok: true, score: undefined });
  });
  it("network errors and 5xx are 'unavailable'", async () => {
    expect(await verifyHcaptcha({ secret: "s", token: "t", fetcher: mockFetch(new Error("boom")) })).toEqual({ ok: false, reason: "unavailable" });
    expect(await verifyTurnstile({ secret: "s", token: "t", fetcher: mockFetch(json({}, 503)) })).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("helpers", () => {
  it("toProvider", () => {
    expect(toProvider("turnstile")).toBe("turnstile");
    expect(toProvider("something")).toBe("none");
    expect(toProvider(null)).toBe("none");
  });
  it("tokenFor reads each widget's field", () => {
    const raw = { "cf-turnstile-response": "a", "h-captcha-response": "b", recaptcha_response: "c" };
    expect(tokenFor("turnstile", raw)).toBe("a");
    expect(tokenFor("hcaptcha", raw)).toBe("b");
    expect(tokenFor("recaptcha", raw)).toBe("c");
  });
});

describe("verifyCaptcha", () => {
  const env = { SECRET_KEY: "test-secret-key-0123456789abcdef0123456789", HCAPTCHA_SECRET_KEY: "platform-h" } as Env;
  const hc = { provider: "hcaptcha" as const, secretEnc: null, minScore: 0.5 };

  it("skips forms without captcha", async () => {
    expect(await verifyCaptcha(env, { provider: "none", secretEnc: null, minScore: 0.5 }, {}, null)).toEqual({ ok: true, skipped: true });
  });
  it("rejects a missing token without calling the provider", async () => {
    const f = mockFetch(json({ success: true }));
    expect(await verifyCaptcha(env, hc, {}, null, f)).toEqual({ ok: false, message: CAPTCHA_FAILED });
    expect(f).not.toHaveBeenCalled();
  });
  it("uses the platform secret when the form has none", async () => {
    const f = mockFetch(json({ success: true }));
    expect(await verifyCaptcha(env, hc, { "h-captcha-response": "tok" }, "1.1.1.1", f)).toEqual({ ok: true });
    expect(sentBody(f).get("secret")).toBe("platform-h");
  });
  it("decrypts the form's own secret", async () => {
    const secretEnc = await encryptSecret(env, "form-secret");
    const f = mockFetch(json({ success: true }));
    await verifyCaptcha(env, { provider: "turnstile", secretEnc, minScore: 0.5 }, { "cf-turnstile-response": "tok" }, null, f);
    expect(sentBody(f).get("secret")).toBe("form-secret");
  });
  it("rejects when no secret is available or it cannot be decrypted", async () => {
    const t = { provider: "turnstile" as const, secretEnc: null, minScore: 0.5 };
    expect(await verifyCaptcha(env, t, { "cf-turnstile-response": "x" }, null, mockFetch(json({})))).toEqual({ ok: false, message: CAPTCHA_MISCONFIGURED });
    const bad = { ...t, secretEnc: "not-valid-ciphertext" };
    expect(await verifyCaptcha(env, bad, { "cf-turnstile-response": "x" }, null, mockFetch(json({})))).toEqual({ ok: false, message: CAPTCHA_MISCONFIGURED });
  });
  it("rejects invalid tokens and accepts provider outages as unverified", async () => {
    expect(await verifyCaptcha(env, hc, { "h-captcha-response": "x" }, null, mockFetch(json({ success: false })))).toEqual({
      ok: false,
      message: CAPTCHA_FAILED,
    });
    expect(await verifyCaptcha(env, hc, { "h-captcha-response": "x" }, null, mockFetch(new Error("down")))).toEqual({ ok: true, unverified: true });
  });
  it("rejects a token solved on another site", async () => {
    const tok = { "h-captcha-response": "x" };
    const solvedOn = (hostname: string) => mockFetch(json({ success: true, hostname }));
    const fromSite = { originHost: "www.customer.test", allowedDomains: null };
    expect(await verifyCaptcha(env, hc, tok, null, solvedOn("spam-farm.test"), fromSite)).toEqual({ ok: false, message: CAPTCHA_FAILED });
    expect(await verifyCaptcha(env, hc, tok, null, solvedOn("customer.test"), fromSite)).toEqual({ ok: true });
    // With an allow-list, a forged Origin does not help: the token's own hostname must be allowed.
    const listed = { originHost: null, allowedDomains: ["customer.test"] };
    expect(await verifyCaptcha(env, hc, tok, null, solvedOn("spam-farm.test"), listed)).toEqual({ ok: false, message: CAPTCHA_FAILED });
    expect(await verifyCaptcha(env, hc, tok, null, solvedOn("www.customer.test"), listed)).toEqual({ ok: true });
  });
});

describe("captchaHostOk", () => {
  it("a forged localhost Origin does not skip the binding", () => {
    expect(captchaHostOk("spam-farm.test", { originHost: "localhost", allowedDomains: ["customer.test"] })).toBe(false);
    expect(captchaHostOk("spam-farm.test", { originHost: "127.0.0.1", allowedDomains: null })).toBe(false);
  });
  it("does not bind tokens solved locally, missing hostnames or server posts without a list", () => {
    expect(captchaHostOk("localhost", { originHost: "localhost", allowedDomains: ["customer.test"] })).toBe(true);
    expect(captchaHostOk(undefined, { originHost: "customer.test", allowedDomains: null })).toBe(true);
    expect(captchaHostOk("anything.test", { originHost: null, allowedDomains: null })).toBe(true);
  });
  it("matches wildcards and www either way", () => {
    expect(captchaHostOk("a.customer.test", { originHost: null, allowedDomains: ["*.customer.test"] })).toBe(true);
    expect(captchaHostOk("customer.test", { originHost: "www.customer.test", allowedDomains: null })).toBe(true);
    expect(captchaHostOk("www.customer.test", { originHost: "customer.test", allowedDomains: null })).toBe(true);
  });
});
