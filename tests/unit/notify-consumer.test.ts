import { describe, expect, it } from "vitest";
import { handleQueue, pickReplyTo, resolveCcField, subjectRef, threadRoot } from "../../src/server/consumer";
import type { Env, Job, PendingSubmission } from "../../src/server/env";
import { createD1, createKv, seedOwner } from "./helpers/d1";

function setup() {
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
    MAIL_FROM: "notifications@notify.example.test",
  } as unknown as Env;
  const { user, form } = seedOwner(db, { email: "owner@example.test" });
  const addr = (id: string, email: string, verified = true, owner = user) =>
    db.prepare(`INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES (?, ?, ?, ?, 1)`).run(id, owner, email, verified ? 1 : null);
  const link = (id: string, delivery = "to") =>
    db.prepare(`INSERT INTO form_recipients (form_id, address_id, created_at, delivery) VALUES (?, ?, 1, ?)`).run(form, id, delivery);
  addr("adr_to", "to@example.test");
  addr("adr_cc", "cc@example.test");
  addr("adr_bcc", "bcc@example.test");
  link("adr_to");
  link("adr_cc", "cc");
  link("adr_bcc", "bcc");
  return { db, env, user, form, sent, addr, link };
}

const run = async (env: Env, jobs: Job[]) => {
  const acked: Job[] = [];
  const retried: Job[] = [];
  await handleQueue(
    { messages: jobs.map((body) => ({ body, attempts: 1, ack: () => acked.push(body), retry: () => retried.push(body) })) } as unknown as MessageBatch<Job>,
    env,
  );
  return { acked, retried };
};

const pending = (form: string, user: string, extra: Partial<PendingSubmission> = {}): PendingSubmission => ({
  id: "sub_01ABCDEFGHJKMNPQRSTVWXYZ12",
  formId: form,
  ownerId: user,
  createdAt: Date.now(),
  isSpam: false,
  spamReason: null,
  email: "visitor@example.test",
  senderName: "Ada",
  subject: null,
  fromName: null,
  replyTo: null,
  siteUrl: null,
  ipHash: null,
  userAgent: null,
  country: null,
  fields: { name: "Ada", email: "visitor@example.test", message: "Hello" },
  linkOrigin: "http://localhost:4322",
  ...extra,
});

type Out = { to_email: string; reply_to: string | null; subject: string; text_body: string; html_body: string | null; headers: string };
const outbox = (db: ReturnType<typeof setup>["db"]) => db.prepare(`SELECT to_email, reply_to, subject, text_body, html_body, headers FROM dev_outbox ORDER BY to_email`).all() as Out[];

/** Ingest, then run the fanned-out notify jobs. */
async function ingestAndNotify(t: ReturnType<typeof setup>, s: PendingSubmission) {
  await run(t.env, [{ t: "ingest", submission: s }]);
  const notifies = t.sent.filter((j) => j.t === "notify");
  await run(t.env, notifies);
  return notifies;
}

describe("Cc and Bcc", () => {
  it("sends every recipient its own copy; Cc is listed, Bcc never is", async () => {
    const t = setup();
    await ingestAndNotify(t, pending(t.form, t.user));
    const mails = outbox(t.db);
    expect(mails.map((m) => m.to_email)).toEqual(["bcc@example.test", "cc@example.test", "to@example.test"]);
    for (const m of mails) {
      expect(m.text_body).toContain("Copied to: cc@example.test");
      expect(m.text_body).not.toContain("bcc@example.test");
      expect(m.html_body ?? "").not.toContain("bcc@example.test");
      expect(JSON.parse(m.headers)).not.toHaveProperty("Cc");
    }
  });
});

describe("ccemail field", () => {
  it("adds only the owner's own verified linked emails and drops the rest silently", async () => {
    const t = setup();
    t.db.prepare(`UPDATE forms SET allow_cc_field = 1`).run();
    t.addr("adr_extra", "extra@example.test");
    t.addr("adr_unverified", "pending@example.test", false);
    t.db.prepare(`INSERT OR IGNORE INTO users (id, name, email, email_verified, created_at, updated_at, plan) VALUES ('usr_2', 'O', 'o2@example.test', 1, 'x', 'x', 'free')`).run();
    t.addr("adr_other", "other@example.test", true, "usr_2");
    const s = pending(t.form, t.user, {
      ccRequested: "Extra@example.test, pending@example.test; other@example.test stranger@evil.test to@example.test, not-an-email",
    });
    const already = new Set(["adr_to", "adr_cc", "adr_bcc"]);
    expect(await resolveCcField(t.env, s, already)).toEqual(["adr_extra"]);

    const notifies = await ingestAndNotify(t, s);
    expect(notifies.map((j) => (j as { addressId: string }).addressId).sort()).toEqual(["adr_bcc", "adr_cc", "adr_extra", "adr_to"]);
    const mails = outbox(t.db);
    expect(mails.map((m) => m.to_email)).toContain("extra@example.test");
    expect(mails.map((m) => m.to_email)).not.toContain("stranger@evil.test");
    expect(mails.find((m) => m.to_email === "to@example.test")!.text_body).toContain("Copied to: cc@example.test, extra@example.test");
  });

  it("is ignored when the form does not allow it", async () => {
    const t = setup();
    t.addr("adr_extra", "extra@example.test");
    expect(await resolveCcField(t.env, pending(t.form, t.user, { ccRequested: "extra@example.test" }), new Set())).toEqual([]);
  });

  it("never sends a forged ccField job to an address the owner does not hold", async () => {
    const t = setup();
    t.db.prepare(`UPDATE forms SET allow_cc_field = 1`).run();
    t.db.prepare(`INSERT OR IGNORE INTO users (id, name, email, email_verified, created_at, updated_at, plan) VALUES ('usr_2', 'O', 'o2@example.test', 1, 'x', 'x', 'free')`).run();
    t.addr("adr_other", "other@example.test", true, "usr_2");
    t.db.prepare(`INSERT INTO submissions (id, form_id, owner_id, created_at, fields) VALUES ('sub_x', ?, ?, 1, '{"a":"b"}')`).run(t.form, t.user);
    await run(t.env, [{ t: "notify", submissionId: "sub_x", formId: t.form, addressId: "adr_other", ccField: ["adr_other"] }]);
    expect(outbox(t.db)).toHaveLength(0);
  });
});

describe("reply-to, subject, grouping, intro, IP, template", () => {
  it("Reply-To order: submission replyto, form reply-to, submitter email", async () => {
    expect(pickReplyTo("a@x.test", "form@x.test", "v@x.test")).toBe("a@x.test");
    expect(pickReplyTo(null, "form@x.test", "v@x.test")).toBe("form@x.test");
    expect(pickReplyTo(null, null, "v@x.test")).toBe("v@x.test");
    expect(pickReplyTo("bad\r\nBcc: x@y", "a@b.com,c@d.com", "v@x.test")).toBe("v@x.test");

    const t = setup();
    t.db.prepare(`UPDATE forms SET reply_to = 'team@example.test'`).run();
    await ingestAndNotify(t, pending(t.form, t.user));
    expect(outbox(t.db)[0]!.reply_to).toBe("team@example.test");
  });

  it("grouping off: a short reference in the subject and no thread headers", async () => {
    const t = setup();
    await ingestAndNotify(t, pending(t.form, t.user));
    const m = outbox(t.db).find((x) => x.to_email === "to@example.test")!;
    expect(m.subject).toBe(`New submission: F from Ada ${subjectRef("sub_01ABCDEFGHJKMNPQRSTVWXYZ12")}`);
    expect(m.subject.endsWith("#WXYZ12")).toBe(true);
    const h = JSON.parse(m.headers);
    expect(h["In-Reply-To"]).toBeUndefined();
  });

  it("grouping on: a stable thread root per form and recipient, stable subject", async () => {
    const t = setup();
    t.db.prepare(`UPDATE forms SET email_grouping = 1, default_subject = 'Lead: {field:message}'`).run();
    await ingestAndNotify(t, pending(t.form, t.user, { subject: "Lead: {field:message}" }));
    const m = outbox(t.db).find((x) => x.to_email === "to@example.test")!;
    expect(m.subject).toBe("Lead: Hello");
    const h = JSON.parse(m.headers);
    const root = threadRoot(t.env, t.form, "adr_to");
    expect(root).toBe(`<thread.${t.form}.adr_to@notify.example.test>`);
    expect(h["In-Reply-To"]).toBe(root);
    expect(h.References).toBe(root);
    expect(h["Message-ID"]).toBeUndefined(); // Cloudflare owns Message-ID
  });

  it("intro text, visitor IP and template come from the form", async () => {
    const t = setup();
    t.db.prepare(`UPDATE forms SET intro_text = 'Message from {field:name}', show_visitor_ip = 1, email_template = 'plain'`).run();
    await ingestAndNotify(t, pending(t.form, t.user, { ipAddress: "198.51.100.7" }));
    const m = outbox(t.db).find((x) => x.to_email === "to@example.test")!;
    expect(m.text_body).toContain("Message from Ada");
    expect(m.text_body).toContain("Visitor IP: 198.51.100.7");
    expect(m.html_body).toBeNull();
  });

  it("does not show a stored IP once the form switches visitor IP off", async () => {
    const t = setup();
    await ingestAndNotify(t, pending(t.form, t.user, { ipAddress: "198.51.100.7" }));
    expect(outbox(t.db)[0]!.text_body).not.toContain("198.51.100.7");
  });
});
