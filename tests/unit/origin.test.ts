import { describe, expect, it } from "vitest";
import { checkOrigin, hostMatches, hostOf, parseAllowedDomains, pickRedirect } from "../../src/server/origin";

describe("parseAllowedDomains", () => {
  it("reads JSON arrays and comma lists, normalising entries", () => {
    expect(parseAllowedDomains('["Example.com", "*.foo.org"]')).toEqual(["example.com", "*.foo.org"]);
    expect(parseAllowedDomains("https://example.com/contact, shop.example.com:8443 ,\n*.bar.dev")).toEqual([
      "example.com",
      "shop.example.com",
      "*.bar.dev",
    ]);
  });
  it("treats empty values as any origin", () => {
    for (const v of [null, undefined, "", "[]", " , "]) expect(parseAllowedDomains(v)).toBeNull();
  });
});

describe("hostMatches", () => {
  it("matches exact hosts and www", () => {
    expect(hostMatches("example.com", "example.com")).toBe(true);
    expect(hostMatches("www.example.com", "example.com")).toBe(true);
    expect(hostMatches("shop.example.com", "example.com")).toBe(false);
    expect(hostMatches("evilexample.com", "example.com")).toBe(false);
  });
  it("matches wildcards for subdomains and the apex", () => {
    expect(hostMatches("a.b.example.com", "*.example.com")).toBe(true);
    expect(hostMatches("example.com", "*.example.com")).toBe(true);
    expect(hostMatches("example.com.evil.net", "*.example.com")).toBe(false);
    expect(hostMatches("notexample.com", "*.example.com")).toBe(false);
  });
});

describe("checkOrigin", () => {
  it("always accepts our own dashboard host, so its test button works with any allow-list", () => {
    expect(checkOrigin("https://app.webfreeform.com", ["example.com"], false, "app.webfreeform.com")).toEqual({ ok: true });
    expect(checkOrigin("https://evil.example", ["example.com"], false, "app.webfreeform.com")).toEqual({ ok: false, reason: "not_allowed" });
  });
  const list = ["example.com", "*.example.org"];
  it("allows everything without a list", () => {
    expect(checkOrigin(null, null)).toEqual({ ok: true });
    expect(checkOrigin("https://anything.test", null)).toEqual({ ok: true });
  });
  it("enforces the list", () => {
    expect(checkOrigin("https://www.example.com", list).ok).toBe(true);
    expect(checkOrigin("https://x.example.org/page", list).ok).toBe(true);
    expect(checkOrigin("https://evil.test", list)).toEqual({ ok: false, reason: "not_allowed" });
  });
  it("always allows localhost", () => {
    expect(checkOrigin("http://localhost:4321", list).ok).toBe(true);
    expect(checkOrigin("http://127.0.0.1:8080/form", list).ok).toBe(true);
    expect(checkOrigin("http://my.localhost", list).ok).toBe(true);
  });
  it("rejects missing origin unless server-side posts are allowed", () => {
    expect(checkOrigin(null, list)).toEqual({ ok: false, reason: "no_origin" });
    expect(checkOrigin("null", list)).toEqual({ ok: false, reason: "no_origin" });
    expect(checkOrigin(null, list, true).ok).toBe(true);
  });
  it("hostOf ignores non-http schemes", () => {
    expect(hostOf("file:///x")).toBeNull();
    expect(hostOf("https://A.Example.com:8443/x")).toBe("a.example.com");
  });
});

describe("pickRedirect", () => {
  const requestUrl = "https://api.example.test/submit";
  it("honours a same-site redirect", () => {
    expect(
      pickRedirect({ requested: "https://site.test/thanks?x=1", origin: "https://site.test", formRedirect: null, requestUrl }),
    ).toBe("https://site.test/thanks?x=1");
  });
  it("ignores cross-site, non-http and malformed redirects", () => {
    for (const requested of ["https://evil.test/", "javascript:alert(1)", "not a url"]) {
      expect(pickRedirect({ requested, origin: "https://site.test", formRedirect: null, requestUrl })).toBe(
        "https://api.example.test/thanks",
      );
    }
  });
  it("ignores the redirect field when there is no origin", () => {
    expect(pickRedirect({ requested: "https://site.test/x", origin: null, formRedirect: null, requestUrl })).toBe(
      "https://api.example.test/thanks",
    );
  });
  it("falls back to the form's redirect", () => {
    expect(
      pickRedirect({ requested: "https://evil.test/", origin: "https://site.test", formRedirect: "https://site.test/done", requestUrl }),
    ).toBe("https://site.test/done");
  });
});
