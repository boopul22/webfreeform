import { describe, expect, it } from "vitest";
import { CSV_LIMIT_MESSAGE, csvCell, exportCsv, takeCsvExport } from "../../src/server/app/csv";
import { FREE_LIMITS } from "../../src/server/app/features";
import type { Env } from "../../src/server/env";
import { createD1, createKv, seedOwner } from "./helpers/d1";

const sid = (n: number) => `sub_${String(n).padStart(26, "0")}`;

function setup() {
  const { db, d1 } = createD1();
  const { kv, store } = createKv();
  const env = { DB: d1, CACHE: kv, ENVIRONMENT: "test", SECRET_KEY: "s" } as unknown as Env;
  const { user, form } = seedOwner(db);
  const add = (n: number, fields: Record<string, string>, spam = false) =>
    db
      .prepare(`INSERT INTO submissions (id, form_id, owner_id, created_at, is_spam, email, fields) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(sid(n), form, user, 1_700_000_000_000 + n, spam ? 1 : 0, fields.email ?? null, JSON.stringify(fields));
  return { db, env, store, user, form, add };
}

const parse = (body: string) => body.replace(/^﻿/, "").trim().split("\r\n");

describe("csvCell", () => {
  it("guards formulas and quotes", () => {
    expect(csvCell("=1+1")).toBe(`"'=1+1"`);
    expect(csvCell('say "hi"')).toBe(`"say ""hi"""`);
    expect(csvCell(null)).toBe(`""`);
  });
});

describe("exportCsv", () => {
  it("exports every field, newest first", async () => {
    const { env, user, form, add } = setup();
    add(1, { name: "Ada", message: "one" });
    add(2, { name: "Bob", phone: "123" });
    const { body, filename } = await exportCsv(env, user, form, false);
    const lines = parse(body);
    expect(lines[0]).toBe(`"submission_id","submitted_at","reply_to_email","email_subject","name","phone","message"`);
    expect(lines[1]).toContain(sid(2));
    expect(lines[2]).toContain(sid(1));
    expect(filename).toMatch(/^submissions-f-\d{4}-\d{2}-\d{2}\.csv$/);
  });
  it("exports only the chosen fields, in the chosen order", async () => {
    const { env, user, form, add } = setup();
    add(1, { name: "Ada", message: "one", secret: "x" });
    const lines = parse((await exportCsv(env, user, form, false, { fields: ["message", "name"] })).body);
    expect(lines[0]).toBe(`"submission_id","submitted_at","reply_to_email","email_subject","message","name"`);
    expect(lines[1]).toMatch(/"one","Ada"$/);
  });
  it("exports only the selected rows of the right folder", async () => {
    const { env, user, form, add } = setup();
    for (let i = 1; i <= 5; i++) add(i, { n: String(i) });
    add(6, { n: "6" }, true);
    const lines = parse((await exportCsv(env, user, form, false, { ids: [sid(2), sid(4), sid(6), "junk"] })).body);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(sid(4));
    expect(lines[2]).toContain(sid(2));
  });
  it("selects across D1's parameter limit in chunks", async () => {
    const { env, user, form, add } = setup();
    const ids: string[] = [];
    for (let i = 1; i <= 150; i++) (add(i, { n: String(i) }), ids.push(sid(i)));
    const lines = parse((await exportCsv(env, user, form, false, { ids })).body);
    expect(lines).toHaveLength(151);
  });
  it("adds spam_reason in the spam folder", async () => {
    const { env, user, form, add } = setup();
    add(1, { n: "1" }, true);
    const lines = parse((await exportCsv(env, user, form, true)).body);
    expect(lines[0]).toContain(`"spam_reason"`);
  });
  it("404s for someone else's form", async () => {
    const { env, form } = setup();
    await expect(exportCsv(env, "usr_other", form, false)).rejects.toMatchObject({ status: 404 });
  });
});

describe("export rate limit", () => {
  it("allows the plan's exports per hour, then 429", async () => {
    const { env, user, store } = setup();
    const now = 5 * 3_600_000 + 10;
    const limit = FREE_LIMITS.submissions.csvExportsPerHour;
    for (let i = 0; i < limit; i++) await takeCsvExport(env, user, now);
    await expect(takeCsvExport(env, user, now)).rejects.toMatchObject({ status: 429, message: CSV_LIMIT_MESSAGE });
    expect(store.get(`csv:h:${user}:5`)).toBe(String(limit));
    // Next hour starts fresh.
    await expect(takeCsvExport(env, user, now + 3_600_000)).resolves.toBeUndefined();
  });
  it("counts exportCsv calls and does not count a refused form", async () => {
    const { env, user, form, store } = setup();
    await exportCsv(env, user, form, false);
    await expect(exportCsv(env, user, "frm_nope", false)).rejects.toMatchObject({ status: 404 });
    const key = [...store.keys()].find((k) => k.startsWith(`csv:h:${user}:`))!;
    expect(store.get(key)).toBe("1");
  });
});
