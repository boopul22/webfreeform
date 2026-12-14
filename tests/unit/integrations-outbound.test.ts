import { describe, expect, it } from "vitest";
import { checkOutboundUrl, dnsProblem, isPrivateIPv4, isPrivateIPv6, sanitiseText, sendRequest } from "../../src/server/integrations/outbound";
import { sendWebhook, signatureHeader, verifySignature, webhookBody } from "../../src/server/integrations/webhook";
import { doh, json, mockFetch, setup } from "./integrations-helpers";

describe("R-OUT-2 address ranges", () => {
  it.each(["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1", "192.0.2.5"])(
    "rejects private IPv4 %s",
    (ip) => expect(isPrivateIPv4(ip)).toBe(true),
  );
  it.each(["93.184.216.34", "1.1.1.1", "172.32.0.1", "8.8.8.8"])("accepts public IPv4 %s", (ip) => expect(isPrivateIPv4(ip)).toBe(false));
  it.each(["::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "2001:db8::1", "64:ff9b::a00:1", "2002:c0a8:0101::1", "100::1", "2001::5efe:a00:1", "2001:0:4136:e378:8000:63bf:3fff:fdd2", "2001:2::1", "2001:10::1", "3fff::1", "5f00::1", "4000::1", "1::1"])(
    "rejects private IPv6 %s",
    (ip) => expect(isPrivateIPv6(ip)).toBe(true),
  );
  it.each(["2606:4700:4700::1111", "2a00:1450:4001:80b::200e", "::ffff:8.8.8.8", "2002:0808:0808::1"])("accepts public IPv6 %s", (ip) =>
    expect(isPrivateIPv6(ip)).toBe(false),
  );
  it("treats garbage answers as unsafe", () => {
    expect(isPrivateIPv4("1.2.3")).toBe(true);
    expect(isPrivateIPv6("zz::1")).toBe(true);
  });
});

describe("DoH check", () => {
  it("rejects a host that resolves to a private address", async () => {
    mockFetch((u) => doh(u, "10.0.0.5")!);
    expect(await dnsProblem("hooks.example.com")).toMatch(/private/);
  });
  it("rejects a private AAAA answer even when A is public", async () => {
    mockFetch((u) => (u.searchParams.get("type") === "A" ? json({ Status: 0, Answer: [{ type: 1, data: "1.1.1.1" }] }) : json({ Status: 0, Answer: [{ type: 28, data: "::1" }] })));
    expect(await dnsProblem("hooks.example.com")).toMatch(/private/);
  });
  it("rejects NXDOMAIN and empty answers", async () => {
    mockFetch(() => json({ Status: 3 }));
    expect(await dnsProblem("nope.example.com")).toMatch(/does not exist/);
    mockFetch(() => json({ Status: 0, Answer: [] }));
    expect(await dnsProblem("empty.example.com")).toMatch(/no public address/);
  });
  it("ignores CNAME records and checks the final addresses", async () => {
    mockFetch((u) =>
      u.searchParams.get("type") === "A" ? json({ Status: 0, Answer: [{ type: 5, data: "x.example.net." }, { type: 1, data: "93.184.216.34" }] }) : json({ Status: 0 }),
    );
    expect(await dnsProblem("hooks.example.com")).toBeNull();
  });
  it("checks URL rules before DNS, and refuses our own hosts", async () => {
    const { env } = setup({ API_HOST: "api.webfreeform.com", APP_ORIGIN: "https://app.webfreeform.com" });
    const { calls } = mockFetch((u) => doh(u)!);
    expect(await checkOutboundUrl(env, "http://hooks.example.com/x")).toMatch(/https/);
    expect(await checkOutboundUrl(env, "https://2130706433/")).toMatch(/IP/);
    expect(await checkOutboundUrl(env, "https://api.webfreeform.com/submit")).toMatch(/this service/);
    expect(await checkOutboundUrl(env, "https://app.webfreeform.com/x")).toMatch(/this service/);
    expect(calls).toHaveLength(0);
    expect(await checkOutboundUrl(env, "https://hooks.example.com/x")).toBeNull();
    expect(calls.map((c) => new URL(c.url).hostname)).toEqual(["cloudflare-dns.com", "cloudflare-dns.com"]);
  });
});

describe("sendRequest (R-OUT-3)", () => {
  it("never follows redirects and counts 3xx as a failure", async () => {
    const { calls } = mockFetch(() => new Response(null, { status: 302, headers: { Location: "http://127.0.0.1/" } }));
    const r = await sendRequest("https://hooks.example.com/x", { body: "{}" });
    expect(r.ok).toBe(false);
    expect(r.status).toBe(302);
    expect(r.error).toMatch(/redirect/);
    expect(calls[0]!.redirect).toBe("manual");
    expect(calls).toHaveLength(1);
  });
  it("turns a timeout into a failure", async () => {
    mockFetch(() => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    });
    const r = await sendRequest("https://hooks.example.com/x", { body: "{}" });
    expect(r).toMatchObject({ ok: false, status: null, error: "Timed out after 10 seconds." });
  });
  it("reads at most 16 KB and keeps 256 sanitised characters of an error", async () => {
    const big = "x".repeat(100_000);
    mockFetch(() => new Response(`bad\u0000\n${big}`, { status: 500 }));
    const r = await sendRequest("https://hooks.example.com/x", { body: "{}" });
    expect(r.body.length).toBeLessThanOrEqual(16 * 1024);
    expect(r.error!.length).toBeLessThanOrEqual(256);
    expect(r.error).not.toMatch(/[\u0000\n]/);
  });
  it("passes Retry-After through", async () => {
    mockFetch(() => new Response("slow down", { status: 429, headers: { "Retry-After": "120" } }));
    expect((await sendRequest("https://hooks.example.com/x", {})).retryAfter).toBe(120);
  });
  it("sanitises text", () => {
    expect(sanitiseText("a‮ b\n\n c")).toBe("a b c");
  });
});

describe("generic webhook", () => {
  const payload = {
    formId: "frm_1",
    formName: "Contact",
    submissionId: "sub_1",
    submittedAt: Date.UTC(2026, 11, 13, 10, 0, 0),
    fields: { name: "Ada", message: "Hi" },
    attachments: [],
  };

  it("signs t + '.' + body with HMAC-SHA256 and verifies within 5 minutes", async () => {
    const body = webhookBody(payload);
    const header = await signatureHeader("whsec_test", body, 1_765_620_000_000);
    expect(header).toMatch(/^t=1765620000,v1=[0-9a-f]{64}$/);
    expect(await verifySignature("whsec_test", body, header, 1_765_620_100_000)).toBe(true);
    expect(await verifySignature("whsec_other", body, header, 1_765_620_100_000)).toBe(false);
    expect(await verifySignature("whsec_test", `${body} `, header, 1_765_620_100_000)).toBe(false);
    expect(await verifySignature("whsec_test", body, header, 1_765_620_000_000 + 301_000)).toBe(false);
  });

  it("posts the documented JSON with fixed headers only", async () => {
    const { env } = setup();
    const { calls } = mockFetch((u) => doh(u) ?? new Response("ok", { status: 200 }));
    const r = await sendWebhook(env, { url: "https://hooks.example.com/in", secret: "whsec_abc" }, payload, "dlv_1");
    expect(r.ok).toBe(true);
    const post = calls.find((c) => c.url === "https://hooks.example.com/in")!;
    expect(JSON.parse(post.body)).toEqual({
      form_id: "frm_1",
      submission_id: "sub_1",
      submitted_at: "2026-12-13T10:00:00.000Z",
      fields: { name: "Ada", message: "Hi" },
      attachments: [],
    });
    expect(Object.keys(post.headers).sort()).toEqual(["content-type", "user-agent", "x-webfreeform-delivery", "x-webfreeform-signature"]);
    expect(post.headers["user-agent"]).toBe("WebfreeForm-Webhook/1");
    expect(await verifySignature("whsec_abc", post.body, post.headers["x-webfreeform-signature"]!)).toBe(true);
    expect(post.redirect).toBe("manual");
  });

  it("re-checks DNS before each send and refuses a host that now points inside", async () => {
    const { env } = setup();
    const { calls } = mockFetch((u) => doh(u, "127.0.0.1") ?? new Response("ok"));
    const r = await sendWebhook(env, { url: "https://rebind.example.com/in", secret: "s" }, payload, "dlv_1");
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/private/) });
    expect(calls.some((c) => c.url.startsWith("https://rebind.example.com"))).toBe(false);
  });

  it("treats 410 as permanent and other errors as temporary", async () => {
    const { env } = setup();
    mockFetch((u) => doh(u) ?? new Response("gone", { status: 410 }));
    expect((await sendWebhook(env, { url: "https://hooks.example.com/in", secret: "s" }, payload, "d")).permanent).toBe(true);
    mockFetch((u) => doh(u) ?? new Response("oops", { status: 503 }));
    expect((await sendWebhook(env, { url: "https://hooks.example.com/in", secret: "s" }, payload, "d")).permanent).toBe(false);
  });
});
