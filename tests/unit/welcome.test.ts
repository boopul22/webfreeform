import { describe, expect, it } from "vitest";
import { welcomeEmail } from "../../src/server/email/templates/welcome";

const base = {
  appName: "WebfreeForm",
  accessKey: "11111111-2222-3333-4444-555555555555",
  submitUrl: "https://api.webfreeform.com/submit",
  formUrl: "https://app.webfreeform.com/forms/frm_1/setup",
  docsUrl: "https://webfreeform.com/docs",
};

describe("welcomeEmail", () => {
  it("gives the key, a ready form and the next steps in both parts", () => {
    const m = welcomeEmail(base);
    expect(m.subject).toBe("Your WebfreeForm access key is ready");
    for (const part of [m.text, m.html]) {
      expect(part).toContain(base.accessKey);
      expect(part).toContain(base.formUrl);
      expect(part).toContain("not spam");
      expect(part).toContain("https://webfreeform.com/docs");
    }
    expect(m.text).toContain(`<form action="${base.submitUrl}" method="POST">`);
    expect(m.text).toContain(`name="access_key" value="${base.accessKey}"`);
  });
  it("escapes the snippet in the HTML part, so the form shows as text", () => {
    const m = welcomeEmail(base);
    expect(m.html).toContain("&lt;form action=&quot;https://api.webfreeform.com/submit&quot;");
    expect(m.html).not.toContain("<form");
    expect(m.html).not.toMatch(/<img|<script/i);
  });
  it("leaves out the docs line when there is no site origin", () => {
    const m = welcomeEmail({ ...base, docsUrl: null });
    expect(m.text).not.toContain("/docs");
    expect(m.html).not.toContain("/docs");
  });
});
