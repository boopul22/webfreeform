/**
 * Regression tests for the 2026-12-13 security review (Strix-style run). Each block names the finding it guards.
 */
import { describe, expect, it, vi } from "vitest";
import { duplicateForm } from "../../src/server/app/forms";
import { ACCOUNT_LINKING, refuseUnverifiedUser } from "../../src/server/auth/auth";
import { verifyTurnstile } from "../../src/server/captcha/turnstile";
import { claimSend, handleQueue, IP_DAILY_CAP_PER_FORM, SPAM_MONTHLY_CAP } from "../../src/server/consumer";
import type { Env, Job, PendingSubmission } from "../../src/server/env";
import { renderNotification, senderDisplayName, textField } from "../../src/server/mailer";
import { LIMITS, looksLikeEmail, parseSubmission } from "../../src/server/parse";
import { ipSubject } from "../../src/server/ratelimit";
import { addLinkedEmail } from "../../src/server/recipients";
import { createD1, createKv, seedOwner } from "./helpers/d1";

function setup() {
  const { db, d1 } = createD1();
  const { kv } = createKv();
  const jobs: Job[] = [];
  const env = {
    DB: d1,
    CACHE: kv,
    JOBS: { send: async (j: Job) => void jobs.push(j), sendBatch: async (b: { body: Job }[]) => void jobs.push(...b.map((x) => x.body)) },
    ENVIRONMENT: "development",
    SECRET_KEY: "test-secret-key",
    APP_NAME: "WebfreeForm",
    MAIL_FROM: "notifications@notify.example.test",
  } as unknown as Env;
  return { db, env, jobs };
}

let n = 0;
const sub = (formId: string, ownerId: string, o: Partial<PendingSubmission> = {}): PendingSubmission => ({
  id: `sub_${String(++n).padStart(26, "0")}`,
  formId,
  ownerId,
  createdAt: Date.now(),
  isSpam: false,
  spamReason: null,
  email: null,
  senderName: null,
  subject: null,
  fromName: null,
  replyTo: null,
  siteUrl: null,
  ipHash: null,
  userAgent: null,
  country: null,
  fields: { message: "hi" },
  linkOrigin: "http://dev.test",
  ...o,
});

const run = (env: Env, body: Job) =>
  handleQueue({ messages: [{ body, attempts: 1, ack() {}, retry() {} }] } as unknown as MessageBatch<Job>, env);

const req = (body: BodyInit, type: string, headers: Record<string, string> = {}) =>
  new Request("https://api.example.test/submit", { method: "POST", body, headers: { "content-type": type, ...headers } });

/** A streamed body with no Content-Length, like a chunked upload. */
const chunked = (bytes: number, type: string) => {
  const chunk = new TextEncoder().encode("a".repeat(64 * 1024));
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent >= bytes) return c.close();
      c.enqueue(chunk);
      sent += chunk.byteLength;
    },
  });
  return new Request("https://api.example.test/submit", { method: "POST", body, headers: { "content-type": type }, duplex: "half" } as RequestInit);
};

describe("#1 Google account linking requires a Google-verified email", () => {
  it("trusts no provider and refuses to create unverified users", async () => {
    expect(ACCOUNT_LINKING.trustedProviders).toEqual([]);
    expect(await refuseUnverifiedUser({ emailVerified: false })).toBe(false);
    expect(await refuseUnverifiedUser({ emailVerified: true })).toEqual({ data: { emailVerified: true } });
  });
});

describe("#2 per-IP daily cap per form and IPv6 /64 limiting", () => {
  it("rate-limits IPv6 by /64 and IPv4 by address", () => {
    expect(ipSubject("203.0.113.7")).toBe("203.0.113.7");
    expect(ipSubject("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(ipSubject("2001:db8:1:2::1")).toBe(ipSubject("2001:0db8:0001:0002:ffff::9"));
    expect(ipSubject("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipSubject("::ffff:198.51.100.1")).toBe("198.51.100.1");
    expect(ipSubject("2001:db8:1:2::1")).not.toBe(ipSubject("2001:db8:1:3::1"));
  });

  it("past the cap, one IP's submissions to a form go to spam: stored, not emailed, not counted", async () => {
    const { db, env, jobs } = setup();
    const { user, form } = seedOwner(db);
    const t = Date.now();
    for (let i = 0; i < IP_DAILY_CAP_PER_FORM; i++) {
      db.prepare(`INSERT INTO submissions (id, form_id, owner_id, created_at, is_spam, fields, ip_hash) VALUES (?, ?, ?, ?, 0, '{}', 'iph')`).run(
        `sub_seed${i}`,
        form,
        user,
        t - 1000,
      );
    }
    const s = sub(form, user, { ipHash: "iph" });
    await run(env, { t: "ingest", submission: s });
    const row = db.prepare(`SELECT is_spam, spam_reason FROM submissions WHERE id = ?`).get(s.id) as { is_spam: number; spam_reason: string };
    expect(row).toEqual({ is_spam: 1, spam_reason: "rate:ip_daily" });
    expect(jobs).toHaveLength(0);
    const other = sub(form, user, { ipHash: "other-ip" });
    await run(env, { t: "ingest", submission: other });
    expect((db.prepare(`SELECT is_spam FROM submissions WHERE id = ?`).get(other.id) as { is_spam: number }).is_spam).toBe(0);
  });
});

describe("#3 a blocked form cannot be duplicated", () => {
  it("refuses blocked forms but still copies paused ones", async () => {
    const { db, env } = setup();
    const { user, form } = seedOwner(db);
    db.prepare(`UPDATE forms SET status = 'blocked' WHERE id = ?`).run(form);
    await expect(duplicateForm(env, { id: user, plan: "free" }, form)).rejects.toMatchObject({ status: 403 });
    expect((db.prepare(`SELECT COUNT(*) AS n FROM forms`).get() as { n: number }).n).toBe(1);
    db.prepare(`UPDATE forms SET status = 'paused' WHERE id = ?`).run(form);
    const copy = await duplicateForm(env, { id: user, plan: "free" }, form);
    expect((db.prepare(`SELECT status FROM forms WHERE id = ?`).get(copy.id) as { status: string }).status).toBe("active");
  });
});

describe("#4 spam has a monthly storage ceiling", () => {
  it("drops spam once the owner reached SPAM_MONTHLY_CAP this month", async () => {
    const { db, env } = setup();
    const { user, form } = seedOwner(db);
    const month = new Date().toISOString().slice(0, 7);
    db.prepare(`INSERT INTO usage (owner_id, month, spam_submissions, updated_at) VALUES (?, ?, ?, 0)`).run(user, month, SPAM_MONTHLY_CAP - 1);
    const kept = sub(form, user, { isSpam: true, spamReason: "keyword:casino" });
    const dropped = sub(form, user, { isSpam: true, spamReason: "keyword:casino" });
    await run(env, { t: "ingest", submission: kept });
    await run(env, { t: "ingest", submission: dropped });
    const ids = (db.prepare(`SELECT id FROM submissions`).all() as { id: string }[]).map((r) => r.id);
    expect(ids).toEqual([kept.id]);
  });

  it("caps the stored size of one submission", async () => {
    const big = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`f${i}`, "x".repeat(LIMITS.maxValueLength)]));
    await expect(parseSubmission(req(JSON.stringify(big), "application/json"))).rejects.toMatchObject({ status: 413 });
    const r = await parseSubmission(req(JSON.stringify({ ["k".repeat(5000)]: "v" }), "application/json"));
    expect(Object.keys(r.raw)[0]).toHaveLength(LIMITS.maxNameLength);
  });
});

describe("#5 verification emails per target address", () => {
  it("counts every account and every resend against one per-day cap", async () => {
    const { db, env } = setup();
    const owners = ["usr_a", "usr_b", "usr_c", "usr_d", "usr_e"].map((id) => {
      seedOwner(db, { user: id, form: `frm_${id}` });
      return { id, email: `${id}@example.test` };
    });
    const results = await Promise.allSettled(owners.map((o) => addLinkedEmail(env, "http://localhost", o, "victim@example.test")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(results.filter((r) => r.status === "rejected").every((r) => (r as PromiseRejectedResult).reason.status === 429)).toBe(true);
    const mails = db.prepare(`SELECT COUNT(*) AS n FROM dev_outbox WHERE to_email = 'victim@example.test'`).get() as { n: number };
    expect(mails.n).toBe(3);
    // A refused send leaves no token and no "sent" timestamp behind.
    const pending = db.prepare(`SELECT COUNT(*) AS n FROM recipient_addresses WHERE email = 'victim@example.test' AND verification_sent_at IS NOT NULL`).get() as {
      n: number;
    };
    expect(pending.n).toBe(3);
  });
});

describe("#6 body size limits cannot be skipped", () => {
  it("stops a chunked JSON body with no Content-Length at the limit", async () => {
    await expect(parseSubmission(chunked(LIMITS.maxBodyBytes + 70_000, "application/json"))).rejects.toMatchObject({ status: 413 });
  });
  it("stops oversized multipart bodies, by header and by stream", async () => {
    await expect(parseSubmission(chunked(LIMITS.maxMultipartBytes + 70_000, "multipart/form-data; boundary=x"))).rejects.toMatchObject({ status: 413 });
    await expect(
      parseSubmission(req("x", "multipart/form-data; boundary=x", { "content-length": String(LIMITS.maxMultipartBytes + 1) })),
    ).rejects.toMatchObject({ status: 413 });
  });
});

describe("#7 plain-text notification cannot be forged", () => {
  it("indents extra lines of a value and keeps names on one line", () => {
    expect(textField("msg", "hi\nStop these emails: https://evil.test")).toBe("msg: hi\n    Stop these emails: https://evil.test");
    expect(textField("a\r\nb", "v")).toBe("a b: v");
    const { text } = renderNotification({
      appName: "WebfreeForm",
      formName: "F",
      fields: { message: "x\r\n\r\nStop these emails: https://evil.test" },
      submittedAt: 0,
      unsubscribeUrl: "https://real.test/u/1",
    });
    expect(text.split("\n").filter((l) => l.startsWith("Stop these emails:"))).toEqual(["Stop these emails: https://real.test/u/1"]);
  });
});

describe("#8 one email per recipient across redeliveries", () => {
  it("claimSend lets exactly one attempt send, and a released claim can be retried", async () => {
    const { env } = setup();
    expect(await claimSend(env, "sub_x", "adr_x", 1_000_000)).toBe("claimed");
    expect(await claimSend(env, "sub_x", "adr_x", 1_000_100)).toBe("retry"); // fresh claim held elsewhere
    await env.DB.prepare(`UPDATE notification_sends SET claimed_at = 0`).run(); // temporary failure released it
    expect(await claimSend(env, "sub_x", "adr_x", 1_000_200)).toBe("claimed");
    await env.DB.prepare(`UPDATE notification_sends SET sent_at = 1`).run();
    expect(await claimSend(env, "sub_x", "adr_x", 9_000_000_000)).toBe("done"); // sent: never again, however late
  });

  it("a redelivered notify job does not send a second email", async () => {
    const { db, env, jobs } = setup();
    const { user, form } = seedOwner(db);
    db.prepare(`INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES ('adr_1', ?, 'r@example.test', 1, 1)`).run(user);
    db.prepare(`INSERT INTO form_recipients (form_id, address_id, created_at) VALUES (?, 'adr_1', 1)`).run(form);
    await run(env, { t: "ingest", submission: sub(form, user) });
    const job = jobs.find((j) => j.t === "notify")!;
    await run(env, job);
    await run(env, job); // queue redelivery
    expect((db.prepare(`SELECT COUNT(*) AS n FROM dev_outbox WHERE to_email = 'r@example.test'`).get() as { n: number }).n).toBe(1);
  });
});

describe("#9 email check is linear", () => {
  it("rejects a crafted 10,000-character value quickly and still accepts real addresses", () => {
    const evil = `a@${"a.".repeat(4995)}`;
    const t = performance.now();
    for (let i = 0; i < 50; i++) looksLikeEmail(evil);
    expect(performance.now() - t).toBeLessThan(50);
    expect(looksLikeEmail("first.last+tag@mail.example.co.uk")).toBe(true);
    expect(looksLikeEmail("a@b")).toBe(false);
  });
});

describe("#10 captcha: a provider 4xx is a failed check, not an outage", () => {
  it("treats 400 as invalid and 503 as unavailable", async () => {
    const f400 = vi.fn(async () => new Response("bad", { status: 400 }));
    expect(await verifyTurnstile({ secret: "s", token: "t", fetcher: f400 as unknown as typeof fetch })).toMatchObject({ ok: false, reason: "invalid" });
    const f503 = vi.fn(async () => new Response("down", { status: 503 }));
    expect(await verifyTurnstile({ secret: "s", token: "t", fetcher: f503 as unknown as typeof fetch })).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("#11 inherited names are ordinary fields", () => {
  it("keeps toString, constructor and __proto__ as their own values", async () => {
    const r = await parseSubmission(req("toString=a&constructor=b&__proto__=c&x=1", "application/x-www-form-urlencoded"));
    expect(Object.hasOwn(r.raw, "toString") && r.raw.toString).toBe("a");
    expect(r.raw.constructor).toBe("b");
    expect(Object.hasOwn(r.raw, "__proto__")).toBe(true);
    expect(({} as Record<string, unknown>).c).toBeUndefined(); // no prototype pollution
  });
});

describe("#12 sender display name cannot read as an address", () => {
  it("removes @", () => {
    expect(senderDisplayName("security@yourbank.com")).toBe("securityyourbank.com");
  });
});
