import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { handleQueue } from "../../src/server/consumer";
import type { Env, Job, PendingSubmission } from "../../src/server/env";
import {
  alertThreshold,
  isOverQuota,
  monthOf,
  OVER_QUOTA_MESSAGE,
  quotaKey,
  secondsUntilNextMonth,
} from "../../src/server/quota";
import { handleSubmit } from "../../src/server/submit";
import { createD1, createKv, seedOwner } from "./helpers/d1";

function setup() {
  const { db, d1 } = createD1();
  const { kv, store } = createKv();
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
  const accessKey = (db.prepare(`SELECT access_key AS k FROM forms`).get() as { k: string }).k;
  const app = new Hono<{ Bindings: Env }>();
  app.post("/submit", handleSubmit);
  return { db, env, store, sent, user, form, accessKey, app };
}

let n = 0;
const sub = (formId: string, ownerId: string, isSpam = false): PendingSubmission => ({
  id: `sub_${String(++n).padStart(26, "0")}`, formId, ownerId, createdAt: Date.now(), isSpam, spamReason: isSpam ? "keyword" : null,
  email: null, senderName: null, subject: null, fromName: null, replyTo: null, siteUrl: null, ipHash: null, userAgent: null, country: null,
  fields: { message: "hi" }, linkOrigin: "http://dev.test",
});
const ingest = (env: Env, s: PendingSubmission) =>
  handleQueue({ messages: [{ body: { t: "ingest", submission: s }, attempts: 1, ack() {}, retry() {} }] } as unknown as MessageBatch<Job>, env);

const setUsage = (db: ReturnType<typeof setup>["db"], owner: string, used: number) =>
  db.prepare(
    `INSERT INTO usage (owner_id, month, submissions, updated_at) VALUES (?, ?, ?, 0)
     ON CONFLICT(owner_id, month) DO UPDATE SET submissions = excluded.submissions`,
  ).run(owner, monthOf(Date.now()), used);

const outbox = (db: ReturnType<typeof setup>["db"]) => db.prepare(`SELECT to_email, subject FROM dev_outbox ORDER BY id`).all() as { to_email: string; subject: string }[];

describe("quota helpers", () => {
  it("reports the 80% and 100% alert levels", () => {
    expect(alertThreshold(399, 500)).toBeNull();
    expect(alertThreshold(400, 500)).toBe(80);
    expect(alertThreshold(499, 500)).toBe(80);
    expect(alertThreshold(500, 500)).toBe(100);
    expect(alertThreshold(501, 500)).toBe(100);
    expect(alertThreshold(10, null)).toBeNull();
    expect(alertThreshold(10, 0)).toBeNull();
  });
  it("Retry-After runs to the 1st of next month UTC", () => {
    expect(secondsUntilNextMonth(Date.UTC(2026, 11, 31, 23, 59, 0))).toBe(60);
    expect(secondsUntilNextMonth(Date.UTC(2026, 11, 1))).toBe(31 * 86400);
  });
});

describe("monthly quota (Free: 500 from the plans table)", () => {
  it("the consumer flags the owner at the limit and emails once at 80% and once at 100%", async () => {
    const { db, env, store, user, form } = setup();
    setUsage(db, user, 398);
    await ingest(env, sub(form, user)); // 399
    expect(outbox(db)).toHaveLength(0);
    await ingest(env, sub(form, user)); // 400 = 80%
    await ingest(env, sub(form, user)); // 401
    expect(outbox(db).map((m) => m.subject)).toEqual(["You have used 80% of this month's submissions"]);
    expect(outbox(db)[0]!.to_email).toBe("owner@example.test");
    expect(store.has(quotaKey(user))).toBe(false);

    setUsage(db, user, 499);
    await ingest(env, sub(form, user)); // 500 = limit
    expect(store.get(quotaKey(user))).toBe(monthOf(Date.now()));
    expect(outbox(db).map((m) => m.subject)[1]).toBe("Your forms reached this month's 500 submission limit");
    await ingest(env, sub(form, user)); // 501: tolerated overshoot, no further email
    expect(outbox(db)).toHaveLength(2);
    expect(await isOverQuota(env, user)).toBe(true);
    expect(db.prepare(`SELECT kind, period FROM owner_email_log ORDER BY kind`).all()).toEqual([
      { kind: "quota_100", period: monthOf(Date.now()) },
      { kind: "quota_80", period: monthOf(Date.now()) },
    ]);
  });

  it("an alert is sent once even if the count jumps past 80% (limit lowered, batch), and the text links to preferences", async () => {
    const { db, env, user, form } = setup();
    setUsage(db, user, 470);
    await ingest(env, sub(form, user)); // 471, never hit 400 exactly
    await ingest(env, sub(form, user));
    const mails = db.prepare(`SELECT subject, text_body FROM dev_outbox`).all() as { subject: string; text_body: string }[];
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text_body).toContain("at 80% and at 100%");
    expect(mails[0]!.text_body).toContain("/account/preferences");
  });

  it("owners who turned usage alerts off get no email, but the limit still applies", async () => {
    const { db, env, store, user, form } = setup();
    db.prepare(`INSERT INTO user_preferences (user_id, quota_alerts, updated_at) VALUES (?, 0, 0)`).run(user);
    setUsage(db, user, 399);
    await ingest(env, sub(form, user)); // 80%
    setUsage(db, user, 499);
    await ingest(env, sub(form, user)); // 100%
    expect(outbox(db)).toHaveLength(0);
    expect(store.get(quotaKey(user))).toBe(monthOf(Date.now()));
  });

  it("spam never counts toward the quota", async () => {
    const { db, env, store, user, form } = setup();
    setUsage(db, user, 499);
    await ingest(env, sub(form, user, true));
    const row = db.prepare(`SELECT submissions, spam_submissions FROM usage`).get();
    expect(row).toEqual({ submissions: 499, spam_submissions: 1 });
    expect(store.has(quotaKey(user))).toBe(false);
  });

  it("a stale flag is cleared once the limit is raised, and last month's flag is ignored", async () => {
    const { db, env, store, user } = setup();
    setUsage(db, user, 500);
    store.set(quotaKey(user), "2001-01");
    expect(await isOverQuota(env, user)).toBe(false);
    store.set(quotaKey(user), monthOf(Date.now()));
    expect(await isOverQuota(env, user)).toBe(true);
    db.prepare(`UPDATE users SET submission_limit_override = 1000 WHERE id = ?`).run(user);
    expect(await isOverQuota(env, user)).toBe(false);
    expect(store.has(quotaKey(user))).toBe(false);
  });

  it("/submit rejects with 429 JSON, or a friendly HTML page for plain form posts", async () => {
    const { db, env, store, user, accessKey, app, sent } = setup();
    setUsage(db, user, 500);
    store.set(quotaKey(user), monthOf(Date.now()));

    const json = await app.request(
      "/submit",
      { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ access_key: accessKey, message: "hi" }) },
      env,
    );
    expect(json.status).toBe(429);
    expect(Number(json.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await json.json()).toEqual({ success: false, message: OVER_QUOTA_MESSAGE });

    const html = await app.request(
      "/submit",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", referer: "https://site.test/contact" },
        body: new URLSearchParams({ access_key: accessKey, message: "hi" }).toString(),
      },
      env,
    );
    expect(html.status).toBe(429);
    expect(html.headers.get("content-type")).toContain("text/html");
    const body = await html.text();
    expect(body).toContain("This form is not accepting submissions right now");
    expect(body).toContain(`href="https://site.test/contact"`);
    expect(sent).toHaveLength(0); // nothing was queued

    // Under the limit the same post is accepted.
    store.delete(quotaKey(user));
    const ok = await app.request(
      "/submit",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ access_key: accessKey, message: "hi" }) },
      env,
    );
    expect(ok.status).toBe(200);
    expect(sent).toHaveLength(1);
  });
});
