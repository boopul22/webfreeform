import { describe, expect, it } from "vitest";
import { pickReplyTo } from "../../src/server/consumer";
import { senderDisplayName } from "../../src/server/mailer";

describe("senderDisplayName", () => {
  it("prefers the submission, then the form, then the app name", () => {
    expect(senderDisplayName("Acme Support", "Contact form", "WebfreeForm")).toBe("Acme Support");
    expect(senderDisplayName(null, "Contact form", "WebfreeForm")).toBe("Contact form");
    expect(senderDisplayName("", "  ", "WebfreeForm")).toBe("WebfreeForm");
  });
  it("strips header-breaking and spoofing characters and caps length", () => {
    expect(senderDisplayName('Evil" <admin@bank.test>\r\nBcc: x@y')).toBe("Evil adminbank.test Bcc: xy");
    expect(senderDisplayName("a‮gnp.exe")).toBe("a gnp.exe");
    expect(senderDisplayName("x".repeat(200))).toHaveLength(80);
    expect(senderDisplayName('<>""')).toBe("WebfreeForm");
  });
});

describe("pickReplyTo", () => {
  it("uses the validated replyto, then the submitter email", () => {
    expect(pickReplyTo("help@site.test", "visitor@site.test")).toBe("help@site.test");
    expect(pickReplyTo(null, "visitor@site.test")).toBe("visitor@site.test");
    expect(pickReplyTo(null, null)).toBeUndefined();
  });
  it("drops anything that is not one plain address", () => {
    expect(pickReplyTo("a@b.com\r\nBcc: x@y", "ok@site.test")).toBe("ok@site.test");
    expect(pickReplyTo("a@b.com,c@d.com", null)).toBeUndefined();
    expect(pickReplyTo('"x" <a@b.com>', null)).toBeUndefined();
  });
});
