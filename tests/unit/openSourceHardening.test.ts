import { describe, expect, it } from "vitest";
import { isCaptchaTestSecret } from "../../src/server/captcha";
import { isLocalRequest } from "../../src/server/devLogin";
import { readCappedText } from "../../src/server/parse";

describe("isCaptchaTestSecret", () => {
  it("recognises the providers' published test secrets", () => {
    expect(isCaptchaTestSecret("1x0000000000000000000000000000000AA")).toBe(true);
    expect(isCaptchaTestSecret("2x0000000000000000000000000000000AA")).toBe(true);
    expect(isCaptchaTestSecret("3x0000000000000000000000000000000AA")).toBe(true);
    expect(isCaptchaTestSecret("0x0000000000000000000000000000000000000000")).toBe(true);
    expect(isCaptchaTestSecret(" 6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe ")).toBe(true);
  });
  it("leaves real-looking secrets alone", () => {
    expect(isCaptchaTestSecret("0x4AAAAAAABkMYinukE8nzYS")).toBe(false);
    expect(isCaptchaTestSecret("0xA1b2C3d4E5f60000000000000000000000000000")).toBe(false);
    expect(isCaptchaTestSecret("6Lc_aCMTAAAAAPdmT8jWdzGgB8l8wMQTDJ6lZIs5")).toBe(false);
  });
});

describe("isLocalRequest", () => {
  const req = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });
  it("accepts localhost and LAN requests", () => {
    expect(isLocalRequest(req("http://localhost:5173/api/dev-login"))).toBe(true);
    expect(isLocalRequest(req("http://192.168.1.20:4322/", { "x-forwarded-for": "192.168.1.31" }))).toBe(true);
  });
  it("refuses a public host", () => {
    expect(isLocalRequest(req("https://dev.example.com/api/dev-login"))).toBe(false);
  });
  it("refuses a forged Host when a proxy or tunnel reports a public client", () => {
    expect(isLocalRequest(req("http://localhost/api/dev-login", { "cf-connecting-ip": "203.0.113.9" }))).toBe(false);
    expect(isLocalRequest(req("http://localhost/api/dev-login", { "x-forwarded-for": "127.0.0.1, 198.51.100.4" }))).toBe(false);
  });
});

describe("readCappedText", () => {
  it("returns the text under the cap and null over it", async () => {
    const post = (body: string) => new Request("https://x.test/", { method: "POST", body });
    expect(await readCappedText(post("hello"), 10)).toBe("hello");
    expect(await readCappedText(post("x".repeat(11)), 10)).toBeNull();
  });
});
