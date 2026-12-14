import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Env } from "../../src/server/env";
import { GRACE_PERIOD_DAYS, purgeDeletedData } from "../../src/server/purge";
import { createD1, createKv, DAY, insertSubmission, seedOwner } from "./helpers/d1";

function setup() {
  const { db, d1 } = createD1();
  const { kv } = createKv();
  const env = { DB: d1, CACHE: kv, ENVIRONMENT: "test", SECRET_KEY: "test-secret", APP_NAME: "WebfreeForm" } as unknown as Env;
  return { db, env };
}

const now = 400 * DAY;
const count = (db: DatabaseSync, sql: string, ...p: (string | number)[]) => Number((db.prepare(sql).get(...p) as { n: number }).n);

/**
 * Seed a user `id` with data in every user- or form-linked table. Every value that identifies the user carries
 * the marker `id` (ids, emails, tokens), so a full-table scan can prove nothing is left behind.
 */
function seedFullUser(db: DatabaseSync, id: string, o: { deletedAt?: number | null } = {}) {
  const email = `${id}@example.test`;
  const form = `frm_${id}`;
  const form2 = `frm2_${id}`;
  const adr = `adr_${id}`;
  const iso = new Date(0).toISOString();
  seedOwner(db, { user: id, form, email });
  seedOwner(db, { user: id, form: form2, email });
  db.prepare(`UPDATE users SET deleted_at = ? WHERE id = ?`).run(o.deletedAt ?? null, id);
  db.prepare(`INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES (?, ?, ?, 1, 1)`).run(adr, id, email);
  db.prepare(`INSERT INTO form_recipients (form_id, address_id, created_at) VALUES (?, ?, 1)`).run(form, adr);
  db.prepare(`INSERT INTO form_recipients (form_id, address_id, created_at) VALUES (?, ?, 1)`).run(form2, adr);
  for (let i = 0; i < 3; i++) {
    insertSubmission(db, { id: `sub_${id}_${i}`, form, owner: id, createdAt: 1, expiresAt: null });
    db.prepare(`INSERT INTO notification_sends (submission_id, address_id, claimed_at, sent_at) VALUES (?, ?, 1, 1)`).run(`sub_${id}_${i}`, adr);
  }
  insertSubmission(db, { id: `sub_${id}_f2`, form: form2, owner: id, createdAt: 1, expiresAt: null });
  db.prepare(`INSERT INTO integrations (id, form_id, type, config_enc, created_at, updated_at) VALUES (?, ?, 'webhook', 'x', 1, 1)`).run(
    `int_${id}`,
    form,
  );
  db.prepare(
    `INSERT INTO deliveries (id, form_id, submission_id, integration_id, channel, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'webhook', 'failed', 1, 1)`,
  ).run(`dlv_${id}_1`, form, `sub_${id}_0`, `int_${id}`);
  db.prepare(
    `INSERT INTO deliveries (id, form_id, submission_id, channel, target, status, created_at, updated_at)
     VALUES (?, ?, NULL, 'email', ?, 'bounced', 1, 1)`,
  ).run(`dlv_${id}_2`, form, email);
  db.prepare(
    `INSERT INTO uploads (id, form_id, owner_id, submission_id, r2_key, filename, upload_token_hash, created_at)
     VALUES (?, ?, ?, ?, ?, 'a.pdf', ?, 1)`,
  ).run(`upl_${id}`, form, id, `sub_${id}_1`, `${form}/upl_${id}/a.pdf`, `uth_${id}`);
  db.prepare(
    `INSERT INTO email_tokens (id, purpose, email, user_id, address_id, expires_at, created_at) VALUES (?, 'verify_recipient', ?, ?, ?, 9e15, 1)`,
  ).run(`etk_${id}`, email, id, adr);
  db.prepare(
    `INSERT INTO email_tokens (id, purpose, email, user_id, expires_at, created_at) VALUES (?, 'change_email', ?, ?, 9e15, 1)`,
  ).run(`etk2_${id}`, `new_${email}`, id);
  db.prepare(`INSERT INTO api_keys (id, user_id, name, prefix, key_hash, created_at) VALUES (?, ?, 'k', 'wff', ?, 1)`).run(
    `key_${id}`,
    id,
    `hash_${id}`,
  );
  db.prepare(`INSERT INTO usage (owner_id, month, submissions, updated_at) VALUES (?, '2026-01', 4, 1)`).run(id);
  db.prepare(`INSERT INTO sessions (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?)`).run(
    `ses_${id}`,
    "9999-01-01T00:00:00.000Z",
    `stk_${id}`,
    iso,
    iso,
    id,
  );
  db.prepare(
    `INSERT INTO accounts (id, account_id, provider_id, user_id, access_token, refresh_token, id_token, created_at, updated_at)
     VALUES (?, ?, 'google', ?, ?, ?, ?, ?, ?)`,
  ).run(`acc_${id}`, `g_${id}`, id, `at_${id}`, `rt_${id}`, `it_${id}`, iso, iso);
  db.prepare(`INSERT INTO verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    `ver_${id}`,
    `magic-link:hash_${id}`,
    JSON.stringify({ email, name: "" }),
    "9999-01-01T00:00:00.000Z",
    iso,
    iso,
  );
  // Kept on purpose: the unsubscribe list, the verification rate-limit log, abuse evidence.
  db.prepare(`INSERT INTO suppressions (email, reason, created_at) VALUES (?, 'complaint', 1)`).run(email);
  db.prepare(`INSERT INTO verification_sends (id, owner_id, email, created_at) VALUES (?, ?, ?, 1)`).run(`vs_${id}`, id, email);
  db.prepare(`INSERT INTO abuse_reports (id, form_id, submission_id, reason, created_at) VALUES (?, ?, ?, 'phishing', 1)`).run(
    `abr_${id}`,
    form,
    `sub_${id}_2`,
  );
  return { id, email, form, form2, adr };
}

const KEPT_TABLES = new Set(["suppressions", "verification_sends", "abuse_reports", "dev_outbox"]);

/** Every row of every table (except the deliberately kept ones) that mentions `marker` anywhere. */
function traces(db: DatabaseSync, marker: string) {
  const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`).all() as {
    name: string;
  }[]).map((t) => t.name);
  const hits: string[] = [];
  for (const t of tables) {
    if (KEPT_TABLES.has(t)) continue;
    for (const row of db.prepare(`SELECT * FROM "${t}"`).all()) {
      if (JSON.stringify(row).includes(marker)) hits.push(t);
    }
  }
  return hits;
}

/** Row counts per table, to prove a purge did not touch someone. */
function snapshot(db: DatabaseSync) {
  const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[]).map(
    (t) => t.name,
  );
  return Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT * FROM "${t}"`).all()]));
}

describe("deleted data purge", () => {
  it("uses a 30-day grace period, matching the dashboard copy", () => {
    expect(GRACE_PERIOD_DAYS).toBe(30);
  });

  it("removes a user deleted 31 days ago from every table", async () => {
    const { db, env } = setup();
    seedFullUser(db, "usrgone", { deletedAt: now - 31 * DAY });
    expect(traces(db, "usrgone").length).toBeGreaterThan(10); // the seed really covers the tables

    const r = await purgeDeletedData(env, now);
    expect(r).toMatchObject({ users: 1, forms: 2, submissions: 4 });
    expect(traces(db, "usrgone")).toEqual([]);
  });

  it("keeps suppressions and verification_sends, and keeps abuse reports with the form and submission refs cleared", async () => {
    const { db, env } = setup();
    const u = seedFullUser(db, "usrgone", { deletedAt: now - 31 * DAY });
    await purgeDeletedData(env, now);
    expect(count(db, `SELECT COUNT(*) AS n FROM suppressions WHERE email = ?`, u.email)).toBe(1);
    expect(count(db, `SELECT COUNT(*) AS n FROM verification_sends WHERE owner_id = ?`, u.id)).toBe(1);
    expect(db.prepare(`SELECT form_id, submission_id, reason FROM abuse_reports WHERE id = ?`).get(`abr_${u.id}`)).toEqual({
      form_id: null,
      submission_id: null,
      reason: "phishing",
    });
  });

  it("leaves a user deleted 29 days ago and an active user untouched", async () => {
    const { db, env } = setup();
    seedFullUser(db, "usrrecent", { deletedAt: now - 29 * DAY });
    seedFullUser(db, "usractive");
    const before = snapshot(db);
    const r = await purgeDeletedData(env, now);
    expect(r).toEqual({ users: 0, forms: 0, submissions: 0 });
    expect(snapshot(db)).toEqual(before);
  });

  it("purges only the expired user when others share the database", async () => {
    const { db, env } = setup();
    seedFullUser(db, "usrgone", { deletedAt: now - 31 * DAY });
    seedFullUser(db, "usractive");
    seedFullUser(db, "usrrecent", { deletedAt: now - 29 * DAY });
    const active = traces(db, "usractive");
    const recent = traces(db, "usrrecent");
    await purgeDeletedData(env, now);
    expect(traces(db, "usrgone")).toEqual([]);
    expect(traces(db, "usractive")).toEqual(active);
    expect(traces(db, "usrrecent")).toEqual(recent);
  });

  it("purges a soft-deleted form of an active user after 30 days, with its submissions; the account stays", async () => {
    const { db, env } = setup();
    const u = seedFullUser(db, "usractive");
    db.prepare(`UPDATE forms SET deleted_at = ? WHERE id = ?`).run(now - 31 * DAY, u.form);
    seedOwner(db, { user: u.id, form: "frm_young" });
    db.prepare(`UPDATE forms SET deleted_at = ? WHERE id = 'frm_young'`).run(now - 29 * DAY);

    const r = await purgeDeletedData(env, now);
    expect(r).toEqual({ users: 0, forms: 1, submissions: 3 });
    expect(traces(db, u.form)).toEqual([]);
    expect(count(db, `SELECT COUNT(*) AS n FROM submissions WHERE form_id = ?`, u.form)).toBe(0);
    expect(count(db, `SELECT COUNT(*) AS n FROM notification_sends`)).toBe(0); // all three were on the purged form
    // The account, its other forms and its account-level data stay.
    expect(count(db, `SELECT COUNT(*) AS n FROM users WHERE id = ?`, u.id)).toBe(1);
    expect(count(db, `SELECT COUNT(*) AS n FROM forms WHERE id IN (?, 'frm_young')`, u.form2)).toBe(2);
    expect(count(db, `SELECT COUNT(*) AS n FROM submissions WHERE form_id = ?`, u.form2)).toBe(1);
    expect(count(db, `SELECT COUNT(*) AS n FROM recipient_addresses WHERE owner_id = ?`, u.id)).toBe(1);
    expect(count(db, `SELECT COUNT(*) AS n FROM form_recipients WHERE form_id = ?`, u.form2)).toBe(1);
    for (const t of ["api_keys", "sessions", "accounts"]) {
      expect(count(db, `SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, u.id)).toBe(1);
    }
    expect(db.prepare(`SELECT form_id, submission_id FROM abuse_reports`).get()).toEqual({ form_id: null, submission_id: null });
  });

  it("is harmless to run twice", async () => {
    const { db, env } = setup();
    seedFullUser(db, "usrgone", { deletedAt: now - 31 * DAY });
    seedFullUser(db, "usractive");
    await purgeDeletedData(env, now);
    const after = snapshot(db);
    expect(await purgeDeletedData(env, now)).toEqual({ users: 0, forms: 0, submissions: 0 });
    expect(snapshot(db)).toEqual(after);
  });

  it("works in bounded batches and resumes where a run stopped", async () => {
    const { db, env } = setup();
    const u = seedFullUser(db, "usrgone", { deletedAt: now - 31 * DAY });
    for (let i = 0; i < 6; i++) insertSubmission(db, { id: `sub_more_${i}`, form: u.form, owner: u.id, createdAt: 1, expiresAt: null });
    // 10 submissions in all; 2 per batch, 2 batches per run.
    const opts = { maxUsers: 25, maxForms: 50, batch: 2, maxBatches: 2 };

    const first = await purgeDeletedData(env, now, opts);
    expect(first).toMatchObject({ users: 0, submissions: 4 }); // row budget = 2 x 2
    expect(count(db, `SELECT COUNT(*) AS n FROM submissions`)).toBe(6);
    expect(count(db, `SELECT COUNT(*) AS n FROM users`)).toBe(1);

    const totals = { users: first.users, forms: first.forms, submissions: first.submissions };
    for (let i = 0; i < 10 && totals.users === 0; i++) {
      const r = await purgeDeletedData(env, now, opts);
      totals.users += r.users;
      totals.forms += r.forms;
      totals.submissions += r.submissions;
    }
    expect(totals).toEqual({ users: 1, forms: 2, submissions: 10 });
    expect(traces(db, "usrgone")).toEqual([]);
  });

  it("caps users and forms per run", async () => {
    const { db, env } = setup();
    for (let i = 0; i < 3; i++) seedFullUser(db, `usrgone${i}`, { deletedAt: now - (31 + i) * DAY });
    const r = await purgeDeletedData(env, now, { maxUsers: 1, maxForms: 50, batch: 500, maxBatches: 4 });
    expect(r.users).toBe(1);
    // Oldest deletion first.
    expect(count(db, `SELECT COUNT(*) AS n FROM users WHERE id = 'usrgone2'`)).toBe(0);
    expect(count(db, `SELECT COUNT(*) AS n FROM users`)).toBe(2);

    const r2 = await purgeDeletedData(env, now, { maxUsers: 25, maxForms: 1, batch: 500, maxBatches: 4 });
    expect(r2.forms).toBe(1);
    expect(r2.users).toBe(0);
  });
});
