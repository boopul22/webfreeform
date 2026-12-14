import { describe, expect, it, vi } from "vitest";
import { duplicateForm, getFormDetail, updateFormSettings } from "../../src/server/app/forms";
import { formSettingsSchema } from "../../src/server/app/validation";
import { handleQueue } from "../../src/server/consumer";
import { humaniseLabel, labelledFields } from "../../src/server/email/labels";
import { renderDigest } from "../../src/server/email/templates/digest";
import {
  PREHEADER_MAX,
  defaultNotificationSubject,
  headerLine,
  notificationSubject,
  preheaderText,
  renderNotification,
  replyMailto,
  shortSubmissionId,
  testSubject,
} from "../../src/server/email/templates/notification";
import type { Env, Job, PendingSubmission } from "../../src/server/env";
import { KNOWN_DISABLE_REASONS, integrationDisabledEmail, notifyIntegrationDisabled } from "../../src/server/integrations/notice";
import { defaultSenderName, senderDisplayName } from "../../src/server/mailer";
import { contextRows, isDashboardTest } from "../../src/server/notifications/context";
import { submissionSpamUrl } from "../../src/server/notifications/links";
import { createD1, createKv, seedOwner } from "./helpers/d1";

const NOW = Date.UTC(2026, 11, 13, 9, 30);
const SUB = "sub_01ABCDEFGHJKMNPQRSTVWXYZ12";
const base = { appName: "WebfreeForm", formName: "Contact", submittedAt: NOW, unsubscribeUrl: "https://api.x.test/u/adr_1.abc" };

// ------------------------------------------------------------------------------------------------ labels

describe("readable labels", () => {
  it("humanises snake, camel and kebab case; keeps names that already read well", () => {
    expect(humaniseLabel("pickup_date")).toBe("Pickup date");
    expect(humaniseLabel("firstName")).toBe("First name");
    expect(humaniseLabel("contact-email")).toBe("Contact email");
    expect(humaniseLabel("Full Name")).toBe("Full Name");
    expect(humaniseLabel("Your message")).toBe("Your message");
    expect(humaniseLabel("email")).toBe("Email");
    expect(humaniseLabel("user_ID")).toBe("User ID");
    expect(humaniseLabel("HTTPReferer")).toBe("HTTP referer");
    expect(humaniseLabel("__phone__")).toBe("Phone");
  });

  it("handles unicode names", () => {
    expect(humaniseLabel("prénom_client")).toBe("Prénom client");
    expect(humaniseLabel("prénomClient")).toBe("Prénom client");
    expect(humaniseLabel("名前")).toBe("名前");
    expect(humaniseLabel("ÜberSchrift")).toBe("Über schrift");
  });

  it("never returns an empty label and stays on one line", () => {
    expect(humaniseLabel("___")).toBe("___");
    expect(humaniseLabel("a\r\nb_c")).toBe("A b c");
    expect(humaniseLabel("x".repeat(300))).toHaveLength(120);
  });

  it("uses the same labels in the HTML and text parts", () => {
    const fields = { pickup_date: "Monday", firstName: "Ada", "Full Name": "Ada Lovelace" };
    for (const template of ["table", "minimal", "compact"] as const) {
      const m = renderNotification({ ...base, fields, template });
      for (const label of ["Pickup date", "First name", "Full Name"]) {
        expect(m.text).toContain(`${label}: `);
        expect(m.html).toContain(`>${label}<`);
      }
      expect(m.html).not.toContain("pickup_date");
      expect(m.text).not.toContain("pickup_date");
    }
  });

  it("escapes labels in HTML and keeps the text part's forging protection", () => {
    const m = renderNotification({ ...base, fields: { "<b>x</b>": "1", note: "a\nStop these emails: https://evil.test" } });
    expect(m.html).not.toContain("<b>x</b>");
    expect(m.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(m.text).toContain("Note: a\n    Stop these emails: https://evil.test");
    expect(m.text.split("\n").filter((l) => l.startsWith("Stop these emails:"))).toEqual(["Stop these emails: https://api.x.test/u/adr_1.abc"]);
  });
});

// ------------------------------------------------------------------------------------------------ empty fields

describe("empty fields", () => {
  const fields = { name: "Ada", company: "", phone: "   ", message: "Hi" };

  it("are hidden by default in every preset and the text part", () => {
    expect(labelledFields(fields).map((f) => f.name)).toEqual(["name", "message"]);
    for (const template of ["table", "minimal", "compact", "plain"] as const) {
      const m = renderNotification({ ...base, fields, template });
      expect(m.text).not.toContain("Company:");
      expect(m.text).not.toContain("Phone:");
      expect(m.html ?? "").not.toContain("Company");
    }
  });

  it("are listed when the form shows them", () => {
    const m = renderNotification({ ...base, fields, showEmpty: true });
    expect(m.text).toContain("Company: ");
    expect(m.html).toContain(">Company<");
  });

  it("an all-empty submission says so instead of an empty table", () => {
    const m = renderNotification({ ...base, fields: { a: "", b: " " } });
    expect(m.text).toContain("No fields were filled in.");
    expect(m.html).toContain("No fields were filled in.");
  });

  it("the custom template's {{fields_table}} follows the setting", () => {
    const m = renderNotification({ ...base, fields, template: "custom", customHtml: "<div>{{fields_table}}</div>" });
    expect(m.html).not.toContain("Company");
    expect(m.html).toContain(">Name<");
  });
});

// ------------------------------------------------------------------------------------------------ preheader

describe("preheader", () => {
  it("is name · email · first line of the message", () => {
    expect(preheaderText({ name: "Ada", email: "ada@example.test", message: "\nFirst line\nSecond line" })).toBe("Ada · ada@example.test · First line");
    expect(preheaderText({ first_name: "Ada", last_name: "Lovelace", Message: "Hello" })).toBe("Ada Lovelace · Hello");
  });

  it("falls back to the first values, and is empty with nothing to show (no boilerplate)", () => {
    expect(preheaderText({ topic: "Billing", order: "42", x: "y", z: "w" })).toBe("Billing · 42 · y");
    expect(preheaderText({ a: "", b: " " })).toBe("");
    const m = renderNotification({ ...base, fields: { a: "" } });
    expect(m.html!.startsWith("<div style=\"font-family")).toBe(true);
  });

  it("is bounded and one line", () => {
    const p = preheaderText({ name: "A".repeat(100), email: "a@b.test", message: "m".repeat(500) });
    expect(p.length).toBeLessThanOrEqual(PREHEADER_MAX);
    expect(p.endsWith("…")).toBe(true);
    expect(preheaderText({ name: "Ada\u202e\r\nBcc: x" })).toBe("Ada Bcc: x");
  });

  it("is hidden and escaped in the HTML part", () => {
    const m = renderNotification({ ...base, fields: { name: `<img src=x onerror=alert(1)>`, message: "Hi" } });
    const html = m.html!;
    expect(html.startsWith(`<div style="display:none;`)).toBe(true);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; · Hi");
  });
});

// ------------------------------------------------------------------------------------------------ header and actions

describe("header line", () => {
  it("shows the time in UTC and the short submission id in every preset", () => {
    expect(shortSubmissionId(SUB)).toBe("TVWXYZ12");
    expect(headerLine(NOW, SUB)).toBe("Received 13 Dec 2026, 09:30 UTC · ID TVWXYZ12");
    expect(headerLine(NOW)).toBe("Received 13 Dec 2026, 09:30 UTC");
    for (const template of ["table", "minimal", "compact", "plain"] as const) {
      const m = renderNotification({ ...base, fields: { a: "b" }, template, submissionId: SUB });
      expect(m.text.split("\n").slice(0, 2)).toEqual([`New submission on "Contact"`, "Received 13 Dec 2026, 09:30 UTC · ID TVWXYZ12"]);
      if (m.html) {
        expect(m.html).toContain("Contact");
        expect(m.html).toContain("Received 13 Dec 2026, 09:30 UTC · ID TVWXYZ12");
      }
    }
    const custom = renderNotification({ ...base, fields: { a: "b" }, template: "custom", customHtml: "<p>Hi</p>", submissionId: SUB });
    expect(custom.html).toContain("ID TVWXYZ12");
  });
});

describe("action links", () => {
  const dash = "https://app.x.test/forms/frm_1/submissions?s=sub_1";
  const spam = submissionSpamUrl("https://app.x.test", "frm_1", "sub_1");

  it("Reply, View in dashboard and Mark as spam in HTML and text", () => {
    expect(spam).toBe("https://app.x.test/forms/frm_1/submissions?s=sub_1&action=spam");
    const m = renderNotification({ ...base, fields: { a: "b" }, replyEmail: "ada@example.test", subject: "Quote request", dashboardUrl: dash, spamUrl: spam });
    expect(m.text).toContain("Reply: mailto:ada@example.test?subject=Re%3A%20Quote%20request");
    expect(m.text).toContain(`View in dashboard: ${dash}`);
    expect(m.text).toContain(`Mark as spam: ${spam}`);
    expect(m.html).toContain(`href="mailto:ada@example.test?subject=Re%3A%20Quote%20request"`);
    expect(m.html).toContain(`href="https://app.x.test/forms/frm_1/submissions?s=sub_1&amp;action=spam"`);
    expect(m.html).toContain(">View in dashboard<");
  });

  it("no Reply link without a valid address", () => {
    for (const bad of [null, "", "not an email", "a@b", "x@y.test,z@w.test", "a b@c.test", `"a"@b.test`]) {
      expect(replyMailto(bad, "s")).toBeNull();
      const m = renderNotification({ ...base, fields: { a: "b" }, replyEmail: bad });
      expect(m.text).not.toContain("Reply:");
      expect(m.html).not.toContain("mailto:");
    }
  });

  it("escapes the mailto address and subject", () => {
    expect(replyMailto("a+b&c=d?x@example.test", "Hi & <bye>\r\nBcc: x@y")).toBe(
      "mailto:a%2Bb%26c%3Dd%3Fx@example.test?subject=Re%3A%20Hi%20%26%20%3Cbye%3E%20Bcc%3A%20x%40y",
    );
    expect(replyMailto("a@example.test", "Re: hello")).toBe("mailto:a@example.test?subject=Re%3A%20hello");
    expect(replyMailto("a@example.test", "")).toBe("mailto:a@example.test");
  });

  it("the plain preset keeps the links as text", () => {
    const m = renderNotification({ ...base, fields: { a: "b" }, template: "plain", replyEmail: "a@example.test", dashboardUrl: dash, spamUrl: spam });
    expect(m.html).toBeUndefined();
    expect(m.text).toContain("Reply: mailto:a@example.test");
    expect(m.text).toContain(`Mark as spam: ${spam}`);
  });
});

// ------------------------------------------------------------------------------------------------ defaults

describe("defaults", () => {
  it("subject: New submission: <form name>, tokens still filled, cleaned and capped", () => {
    expect(defaultNotificationSubject("Contact")).toBe("New submission: Contact");
    expect(defaultNotificationSubject("Contact", "Ada")).toBe("New submission: Contact from Ada");
    expect(defaultNotificationSubject("Contact", "Ada", true)).toBe("New submission: Contact");
    expect(notificationSubject(`${defaultNotificationSubject("C\r\nBcc: x")} {field:name}`, { name: "Ada" })).toBe("New submission: C Bcc: x Ada");
    expect(notificationSubject(defaultNotificationSubject("x".repeat(400)), {})).toHaveLength(150);
  });

  it("sender: <form name> via <app>, bounded and sanitised", () => {
    expect(defaultSenderName("Contact", "WebfreeForm")).toBe("Contact via WebfreeForm");
    expect(senderDisplayName(null, null, defaultSenderName("Contact", "WebfreeForm"), "WebfreeForm")).toBe("Contact via WebfreeForm");
    expect(senderDisplayName("Acme", null, defaultSenderName("Contact", "WebfreeForm"))).toBe("Acme");
    const long = senderDisplayName(defaultSenderName("y".repeat(200), "WebfreeForm"));
    expect(long).toHaveLength(80);
    expect(long.endsWith(" via WebfreeForm")).toBe(true);
    expect(senderDisplayName(defaultSenderName(`security@bank.test" <x>\r\n`, "WebfreeForm"))).toBe("securitybank.test x via WebfreeForm");
    expect(defaultSenderName("  ", "WebfreeForm")).toBeNull();
  });

  it("test sends get a [Test] prefix once", () => {
    expect(testSubject("New submission: F")).toBe("[Test] New submission: F");
    expect(testSubject("[Test] x")).toBe("[Test] x");
    expect(isDashboardTest("https://app.x.test", "https://app.x.test")).toBe(true);
    expect(isDashboardTest("https://app.x.test/forms/f/setup", "https://app.x.test")).toBe(true);
    expect(isDashboardTest("http://localhost:4322", "http://localhost:5173")).toBe(false);
    expect(isDashboardTest("https://evil.test", "https://app.x.test")).toBe(false);
    expect(isDashboardTest(null, "https://app.x.test")).toBe(false);
    expect(isDashboardTest("https://app.x.test", null)).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------ context

describe("context block", () => {
  it("rows come from site_url and source_meta when present", () => {
    expect(contextRows("https://example.test", null)).toEqual([{ label: "Sent from", value: "https://example.test" }]);
    expect(contextRows(null, null)).toEqual([]);
    expect(
      contextRows("https://example.test", { page_url: "https://example.test/quote", referrer: "https://google.test/", utm_source: "news", utm_medium: 5, x: "ignored" }),
    ).toEqual([
      { label: "Page", value: "https://example.test/quote" },
      { label: "Referrer", value: "https://google.test/" },
      { label: "UTM source", value: "news" },
    ]);
  });

  it("is off unless given, separated, escaped and never a link", () => {
    const off = renderNotification({ ...base, fields: { a: "b" } });
    expect(off.text).not.toContain("Context:");
    expect(off.html).not.toContain("Context");
    const on = renderNotification({ ...base, fields: { a: "b" }, context: [{ label: "Sent from", value: `https://e.test/"><script>x</script>` }] });
    expect(on.text).toContain('Context:\n  Sent from: https://e.test/"><script>x</script>');
    expect(on.html).toContain("border-top:1px solid");
    expect(on.html).not.toContain("<script>");
    expect(on.html).not.toContain(`href="https://e.test`);
  });
});

// ------------------------------------------------------------------------------------------------ digest

describe("digest", () => {
  it("uses the readable labels and hides empty values", () => {
    const d = renderDigest({
      appName: "W",
      formName: "F",
      day: "2026-12-13",
      items: [{ id: "s1", submittedAt: NOW, fields: { first_name: "Ada", company: "", pickupDate: "Mon" }, url: null }],
      more: 0,
      inboxUrl: null,
    });
    expect(d.text).toContain("First name: Ada");
    expect(d.text).toContain("Pickup date: Mon");
    expect(d.text).not.toContain("Company");
    expect(d.html).toContain(">First name<");
    expect(d.html).not.toContain("Company");
  });
});

// ------------------------------------------------------------------------------------------------ system alerts

describe("integration alerts", () => {
  const mk = (reason: string) =>
    integrationDisabledEmail({ appName: "W", formName: "Leads", type: "google_sheets", reason, url: "https://app.x.test/forms/frm_1/integrations" });

  it("keep our own reasons and replace anything else", () => {
    for (const r of KNOWN_DISABLE_REASONS) expect(mk(r).text).toContain(r);
    const raw = `Error: 404 {"error":{"message":"Requested entity was not found: spreadsheet 1AbCdEfGhIjKlMnOpQrStUvWxYz"}}\n    at fetch (src/server/integrations/sheets.ts:298)`;
    const m = mk(raw);
    for (const part of [m.subject, m.text, m.html]) {
      expect(part).not.toContain("1AbCdEfGhIjKlMnOpQrStUvWxYz");
      expect(part).not.toContain("sheets.ts");
      expect(part).not.toContain("{");
    }
    expect(m.text).toContain("It kept failing.");
  });

  it("have a stable subject per integration", () => {
    expect(mk("a").subject).toBe(mk("b").subject);
    expect(mk("a").subject).toBe('Google Sheets for "Leads" was switched off');
  });

  it("are sent at most once a day per integration", async () => {
    const { kv } = createKv();
    const send = vi.fn(async () => ({ messageId: "m" }));
    const env = { CACHE: kv, EMAIL: { send }, ENVIRONMENT: "production", APP_NAME: "W", MAIL_FROM: "n@x.test", APP_ORIGIN: "https://app.x.test" } as unknown as Env;
    const o = { email: "owner@x.test", formId: "frm_1", formName: "F", type: "webhook" as const, reason: "It failed 50 times in a row.", integrationId: "int_1" };
    await notifyIntegrationDisabled(env, o);
    await notifyIntegrationDisabled(env, o);
    await notifyIntegrationDisabled(env, { ...o, integrationId: "int_2" });
    expect(send).toHaveBeenCalledTimes(2);
  });
});

// ------------------------------------------------------------------------------------------------ end to end

function setup(extra: Record<string, unknown> = {}) {
  const { db, d1 } = createD1();
  const { kv } = createKv();
  const sent: Job[] = [];
  const env = {
    DB: d1,
    CACHE: kv,
    JOBS: { send: async (j: Job) => void sent.push(j), sendBatch: async (b: { body: Job }[]) => void sent.push(...b.map((x) => x.body)) },
    ENVIRONMENT: "development",
    SECRET_KEY: "test-secret-key",
    APP_NAME: "WebfreeForm",
    APP_ORIGIN: "https://app.example.test",
    MAIL_FROM: "notifications@notify.example.test",
    ...extra,
  } as unknown as Env;
  const { user, form } = seedOwner(db, { email: "owner@example.test" });
  db.prepare(`INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES ('adr_to', ?, 'to@example.test', 1, 1)`).run(user);
  db.prepare(`INSERT INTO form_recipients (form_id, address_id, created_at, delivery) VALUES (?, 'adr_to', 1, 'to')`).run(form);
  return { db, env, user, form, sent };
}

const run = async (env: Env, jobs: Job[]) =>
  handleQueue({ messages: jobs.map((body) => ({ body, attempts: 1, ack: () => {}, retry: () => {} })) } as unknown as MessageBatch<Job>, env);

const pending = (t: ReturnType<typeof setup>, extra: Partial<PendingSubmission> = {}): PendingSubmission => ({
  id: SUB,
  formId: t.form,
  ownerId: t.user,
  createdAt: NOW,
  isSpam: false,
  spamReason: null,
  email: "visitor@example.test",
  senderName: "Ada",
  subject: null,
  fromName: null,
  replyTo: null,
  siteUrl: "https://customer.example.test",
  ipHash: null,
  userAgent: null,
  country: null,
  fields: { name: "Ada", email: "visitor@example.test", company: "", message: "Hello there" },
  linkOrigin: "http://localhost:4322",
  ...extra,
});

type Out = { from_header: string; subject: string; text_body: string; html_body: string | null; headers: string };
async function deliver(t: ReturnType<typeof setup>, s: PendingSubmission): Promise<Out> {
  await run(t.env, [{ t: "ingest", submission: s }]);
  await run(t.env, t.sent.filter((j) => j.t === "notify"));
  return t.db.prepare(`SELECT from_header, subject, text_body, html_body, headers FROM dev_outbox`).get() as Out;
}

describe("notification end to end", () => {
  it("default sender and subject, X- headers, actions, hidden empty fields, no context", async () => {
    const t = setup();
    const m = await deliver(t, pending(t));
    expect(m.from_header).toBe("F via WebfreeForm <notifications@notify.example.test>");
    expect(m.subject).toBe("New submission: F from Ada #WXYZ12");
    const h = JSON.parse(m.headers);
    expect(h["X-WebfreeForm-Form-ID"]).toBe(t.form);
    expect(h["X-WebfreeForm-Submission-ID"]).toBe(SUB);
    expect(h["List-Unsubscribe"]).toBeTruthy();
    expect(m.text_body).toContain("Received 13 Dec 2026, 09:30 UTC · ID TVWXYZ12");
    expect(m.text_body).toContain("Message: Hello there");
    expect(m.text_body).not.toContain("Company");
    expect(m.text_body).toContain("Reply: mailto:visitor@example.test?subject=Re%3A%20New%20submission%3A%20F%20from%20Ada");
    expect(m.text_body).toContain(`View in dashboard: https://app.example.test/forms/${t.form}/submissions?s=${SUB}`);
    expect(m.text_body).toContain(`Mark as spam: https://app.example.test/forms/${t.form}/submissions?s=${SUB}&action=spam`);
    expect(m.text_body).not.toContain("Context:");
    expect(m.html_body).toContain("Ada · visitor@example.test · Hello there");
  });

  it("the form's settings: from name wins, empty fields and the context block on", async () => {
    const t = setup();
    t.db.prepare(`UPDATE forms SET from_name = 'Acme', email_show_empty = 1, email_context = 1`).run();
    const m = await deliver(t, pending(t));
    expect(m.from_header).toBe("Acme <notifications@notify.example.test>");
    expect(m.text_body).toContain("Company: ");
    expect(m.text_body).toContain("Context:\n  Sent from: https://customer.example.test");
  });

  it("a test from the dashboard gets [Test] in the subject; no reply link without an email", async () => {
    const t = setup();
    const m = await deliver(t, pending(t, { siteUrl: "https://app.example.test", email: null, fields: { name: "Test sender", message: "Hi" } }));
    expect(m.subject.startsWith("[Test] New submission: F from Ada")).toBe(true);
    expect(m.text_body).not.toContain("Reply:");
  });
});

// ------------------------------------------------------------------------------------------------ settings

describe("settings", () => {
  it("are off by default, saved, returned and copied by duplicate", async () => {
    const t = setup();
    const owner = { id: t.user, plan: "free" };
    expect((await getFormDetail(t.env, t.user, t.form)).settings).toMatchObject({ emailShowEmpty: false, emailContext: false });
    const d = await updateFormSettings(t.env, owner, t.form, { emailShowEmpty: true, emailContext: true });
    expect(d.settings).toMatchObject({ emailShowEmpty: true, emailContext: true });
    const copy = await duplicateForm(t.env, owner, t.form);
    expect((await getFormDetail(t.env, t.user, copy.id)).settings).toMatchObject({ emailShowEmpty: true, emailContext: true });
    // Leaving them out keeps them.
    const again = await updateFormSettings(t.env, owner, t.form, { emailContext: false });
    expect(again.settings).toMatchObject({ emailShowEmpty: true, emailContext: false });
  });

  it("validation takes booleans only", () => {
    expect(formSettingsSchema.safeParse({ emailShowEmpty: true, emailContext: false }).success).toBe(true);
    expect(formSettingsSchema.safeParse({ emailShowEmpty: "yes" }).success).toBe(false);
  });
});
