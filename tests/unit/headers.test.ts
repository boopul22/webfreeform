import { describe, expect, it } from "vitest";
import { analyticsId, applyBaseHeaders, isSensitivePath, siteCsp, spaCsp } from "../../src/server/headers";

describe("security headers", () => {
  it("site CSP uses the nonce and never unsafe-inline/eval for scripts", () => {
    const csp = siteCsp({ nonce: "abc", dev: false, apiOrigin: "https://api.example.test", frameAncestorsNone: true });
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain("'nonce-abc'");
    expect(script).not.toContain("unsafe");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self' https://api.example.test");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).toContain("https://challenges.cloudflare.com");
  });
  it("dev CSP allows the HMR websocket and skips upgrade-insecure-requests", () => {
    const csp = siteCsp({ nonce: "n", dev: true, frameAncestorsNone: false });
    expect(csp).toContain("ws:");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
  it("SPA CSP only allows same-origin scripts", () => {
    expect(spaCsp({ dev: false })).toContain("script-src 'self';");
    expect(spaCsp({ dev: false })).toContain("connect-src 'self';");
    // The test-submission button posts to the API host.
    expect(spaCsp({ dev: false, apiOrigin: "https://api.webfreeform.com" })).toContain("connect-src 'self' https://api.webfreeform.com;");
  });
  it("SPA CSP allows the Google Picker only when Sheets is available", () => {
    const off = spaCsp({ dev: false });
    expect(off).not.toContain("apis.google.com");
    expect(off).not.toContain("frame-src");
    expect(off).toContain("img-src 'self' data: https://*.googleusercontent.com;");
    const on = spaCsp({ dev: false, apiOrigin: "https://api.webfreeform.com", googlePicker: true });
    expect(on).toContain("script-src 'self' https://apis.google.com;");
    expect(on).toContain("frame-src https://docs.google.com https://drive.google.com;");
    expect(on).toContain("connect-src 'self' https://api.webfreeform.com https://www.googleapis.com");
    expect(on).toContain("frame-ancestors 'none'");
    // The site CSP never gets the Picker hosts.
    expect(siteCsp({ nonce: "n", dev: false, frameAncestorsNone: false })).not.toContain("apis.google.com");
  });
  it("HSTS only in production", () => {
    const a = new Headers();
    applyBaseHeaders(a, { prod: true, pathname: "/" });
    expect(a.get("Strict-Transport-Security")).toContain("max-age=");
    expect(a.get("X-Content-Type-Options")).toBe("nosniff");
    const b = new Headers();
    applyBaseHeaders(b, { prod: false, pathname: "/auth/x" });
    expect(b.get("Strict-Transport-Security")).toBeNull();
    expect(b.get("Referrer-Policy")).toBe("no-referrer");
  });
  it("sensitive paths", () => {
    expect(isSensitivePath("/app")).toBe(true);
    expect(isSensitivePath("/auth/verify")).toBe(true);
    expect(isSensitivePath("/apps")).toBe(false);
    expect(isSensitivePath("/")).toBe(false);
  });
});

describe("siteCsp with Google Analytics", () => {
  it("allows no Google Analytics hosts when analytics is off", () => {
    const csp = siteCsp({ nonce: "n", dev: false, frameAncestorsNone: false });
    expect(csp).not.toContain("googletagmanager");
    expect(csp).not.toContain("google-analytics");
  });
  it("allows the gtag script and collection endpoints only when analytics is on", () => {
    const csp = siteCsp({ nonce: "n", dev: false, frameAncestorsNone: false, analytics: true });
    const directive = (name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";
    expect(directive("script-src")).toContain("https://www.googletagmanager.com");
    expect(directive("connect-src")).toContain("https://*.google-analytics.com");
    expect(directive("connect-src")).toContain("https://*.analytics.google.com");
    expect(directive("script-src")).not.toContain("unsafe-inline");
  });
});

describe("analyticsId", () => {
  it("accepts only a GA4 measurement ID", () => {
    expect(analyticsId("G-ABC123XYZ")).toBe("G-ABC123XYZ");
    expect(analyticsId(" G-ABC123XYZ ")).toBe("G-ABC123XYZ");
    expect(analyticsId("")).toBeNull();
    expect(analyticsId(undefined)).toBeNull();
    expect(analyticsId("UA-12345-1")).toBeNull();
    expect(analyticsId("G-abc'><script>")).toBeNull();
  });
});

describe("Cloudflare Web Analytics in the CSP", () => {
  it("lets site pages load the beacon and send its report", () => {
    const csp = siteCsp({ nonce: "n", dev: false, frameAncestorsNone: false });
    const directive = (name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";
    expect(directive("script-src")).toContain("https://static.cloudflareinsights.com");
    expect(directive("connect-src")).toContain("https://cloudflareinsights.com");
  });
  it("keeps the dashboard free of analytics", () => {
    const csp = spaCsp({ dev: false, apiOrigin: null } as Parameters<typeof spaCsp>[0]);
    expect(csp).not.toContain("cloudflareinsights");
    expect(csp).not.toContain("googletagmanager");
  });
});
