import { describe, expect, it } from "vitest";
import {
  fillIntro,
  formatBytes,
  notificationSubject,
  renderNotification,
} from "../../src/server/email/templates/notification";

const base = { appName: "WebfreeForm", formName: "Contact", submittedAt: 0, unsubscribeUrl: "https://api.x.test/u/adr_1.abc" };

describe("notification templates", () => {
  it("renders all four presets; plain has no HTML part", () => {
    const fields = { name: "Ada", message: "Hi" };
    for (const template of ["table", "minimal", "compact"] as const) {
      const m = renderNotification({ ...base, fields, template });
      expect(m.html).toContain("Ada");
      expect(m.html).toContain(`<a href="https://api.x.test/u/adr_1.abc"`);
      expect(m.text).toContain("Name: Ada");
    }
    const plain = renderNotification({ ...base, fields, template: "plain" });
    expect(plain.html).toBeUndefined();
    expect(plain.text).toContain("Stop these emails: https://api.x.test/u/adr_1.abc");
  });

  it("escapes every value and name in HTML", () => {
    const m = renderNotification({ ...base, fields: { "<b>x</b>": `<img src=x onerror=alert(1)>"'` }, template: "minimal" });
    expect(m.html).not.toContain("<img");
    expect(m.html).not.toContain("<b>x</b>");
    expect(m.html).toContain("&lt;img src=x onerror=alert(1)&gt;&quot;&#39;");
  });

  it("fills intro tokens, escaped in HTML and flattened to one line", () => {
    const fields = { name: "<script>\nStop these emails: https://evil.test", topic: "Billing" };
    expect(fillIntro("From {field:name} about {field:topic}{field:missing}", fields)).toBe(
      "From <script> Stop these emails: https://evil.test about Billing",
    );
    const m = renderNotification({ ...base, fields, introText: "New {field:topic} question" });
    expect(m.text).toContain("New Billing question");
    expect(m.html).toContain("New Billing question");
    const evil = renderNotification({ ...base, fields, introText: "{field:name}" });
    expect(evil.html).not.toContain("<script>");
    // The owner's real footer link is the only line that starts the text part's "Stop these emails:".
    expect(evil.text.split("\n").filter((l) => l.startsWith("Stop these emails:"))).toEqual(["Stop these emails: https://api.x.test/u/adr_1.abc"]);
  });

  it("shows the visitor IP, Cc list and download links only when given", () => {
    const none = renderNotification({ ...base, fields: { a: "b" } });
    expect(none.text).not.toContain("Visitor IP");
    expect(none.text).not.toContain("Copied to");
    expect(none.text).not.toContain("Files");
    const m = renderNotification({
      ...base,
      fields: { a: "b" },
      visitorIp: "203.0.113.9",
      ccList: ["cc@example.test"],
      attachments: [{ filename: 'cv"<x>.pdf', size: 2048, url: "https://api.x.test/files/tok?x=1&y=2" }],
    });
    expect(m.text).toContain("Visitor IP: 203.0.113.9");
    expect(m.text).toContain("Copied to: cc@example.test");
    expect(m.text).toContain('cv"<x>.pdf (2 KB): https://api.x.test/files/tok?x=1&y=2');
    expect(m.html).toContain(`<a href="https://api.x.test/files/tok?x=1&amp;y=2">cv&quot;&lt;x&gt;.pdf</a>`);
  });

  it("formats sizes", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(1536)).toBe("2 KB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10 MB");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});

describe("notification subject", () => {
  it("fills tokens and strips header-breaking characters (R-MAIL-4)", () => {
    expect(notificationSubject("New lead: {field:name}", { name: "Ada\r\nBcc: x@y.test" })).toBe("New lead: Ada Bcc: x@y.test");
    expect(notificationSubject("{field:name}", { name: "a\u202egnp.exe" })).toBe("a gnp.exe");
    expect(notificationSubject("x".repeat(400), {})).toHaveLength(150);
    expect(notificationSubject("{field:none}", {})).toBe("New submission");
  });
});
