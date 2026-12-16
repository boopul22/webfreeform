/**
 * The signed-in hot path: every dashboard API call runs getSessionState. Each D1 query there is a round trip to
 * the primary, so these tests pin how many run and that Better Auth's runtime schema check stays off.
 */
import { describe, expect, it } from "vitest";
import { createAuth, SESSION_COOKIE } from "../../src/server/auth/auth";
import { DELETION_GRACE_MS, getSessionState } from "../../src/server/auth/session";
import type { Env } from "../../src/server/env";
import { createD1 } from "./helpers/d1";

const SECRET = "test-secret-key-that-is-long-enough-for-better-auth";

function setup() {
  const { db, d1 } = createD1();
  const queries: string[] = [];
  const logged = {
    prepare: (sql: string) => (queries.push(sql), d1.prepare(sql)),
    batch: (s: D1PreparedStatement[]) => d1.batch(s),
    exec: (sql: string) => (queries.push(sql), d1.exec(sql)),
  } as unknown as D1Database;
  const env = { DB: logged, ENVIRONMENT: "development", SECRET_KEY: SECRET, APP_NAME: "WebfreeForm", MAIL_FROM: "n@example.test" } as unknown as Env;
  return { db, env, queries };
}

/** Same signed cookie Better Auth sets at sign-in: token, ".", base64 HMAC-SHA256 of the token. */
async function cookieFor(token: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token)));
  return `${SESSION_COOKIE}=${encodeURIComponent(`${token}.${btoa(String.fromCharCode(...sig))}`)}`;
}

function seed(db: ReturnType<typeof setup>["db"], o: { deletedAt?: number | null; status?: string; updatedDaysAgo?: number } = {}) {
  const now = Date.now();
  const iso = new Date(now).toISOString();
  db.prepare(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at, plan, role, status, deleted_at)
     VALUES ('usr_1', 'Owner', 'owner@example.test', 1, ?, ?, 'pro', 'user', ?, ?)`,
  ).run(iso, iso, o.status ?? "active", o.deletedAt ?? null);
  // A session last refreshed `updatedDaysAgo` days ago (30-day lifetime), so the daily refresh would be due.
  const expires = new Date(now + (30 - (o.updatedDaysAgo ?? 0)) * 86_400_000).toISOString();
  db.prepare(
    `INSERT INTO sessions (id, expires_at, token, created_at, updated_at, user_id) VALUES ('ses_1', ?, 'tok_1', ?, ?, 'usr_1')`,
  ).run(expires, iso, iso);
}

const request = async () => new Request("http://localhost:8787/api/app/me", { headers: { cookie: await cookieFor("tok_1") } });

describe("Better Auth options", () => {
  it("turns off the runtime schema check (a new instance per request would repeat it every time)", () => {
    const { env } = setup();
    const auth = createAuth(env, new Request("http://localhost:8787/"));
    expect(auth.options.advanced?.database?.validateSchema).toBe(false);
  });
});

describe("getSessionState", () => {
  it("reads the session and user without schema introspection or an extra users query", async () => {
    const { db, env, queries } = setup();
    seed(db);
    const state = await getSessionState(await request(), env);
    expect(state?.session.user).toMatchObject({ id: "usr_1", email: "owner@example.test", plan: "pro" });
    expect(state?.deletedAt).toBeNull();
    expect(queries.join("\n")).not.toMatch(/pragma_table_info|sqlite_master/i);
    expect(queries.filter((q) => /from\s+"?users"?/i.test(q))).toHaveLength(1);
    expect(queries).toHaveLength(2);
  });

  it("never refreshes the session row: /api/auth/get-session does that and renews the cookie with it", async () => {
    const { db, env, queries } = setup();
    seed(db, { updatedDaysAgo: 2 });
    expect(await getSessionState(await request(), env)).not.toBeNull();
    expect(queries.some((q) => /^\s*update/i.test(q))).toBe(false);
  });

  it("passes deletedAt through inside the grace period and signs out after it", async () => {
    const inGrace = setup();
    const at = Date.now() - 86_400_000;
    seed(inGrace.db, { deletedAt: at });
    expect((await getSessionState(await request(), inGrace.env))?.deletedAt).toBe(at);

    const past = setup();
    seed(past.db, { deletedAt: Date.now() - DELETION_GRACE_MS - 1000 });
    expect(await getSessionState(await request(), past.env)).toBeNull();
  });

  it("treats a blocked account as signed out", async () => {
    const { db, env } = setup();
    seed(db, { status: "blocked" });
    expect(await getSessionState(await request(), env)).toBeNull();
  });
});
