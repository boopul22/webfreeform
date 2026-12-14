import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import {
  authenticateKey,
  checksum,
  crc32,
  createApiKey,
  generateApiKey,
  hashApiKey,
  isWellFormedKey,
  keysInQuery,
  listApiKeys,
  revokeApiKey,
  revokeLeakedKey,
} from "../../src/server/apikeys";
import { AppError } from "../../src/server/app/errors";
import { apiKeyRoutes } from "../../src/server/app/routes/apiKeys";
import type { AppEnv } from "../../src/server/app/http";
import { API_KEY_RE } from "../../src/server/app/validation";
import { sha256Hex } from "../../src/server/ids";
import type { Env } from "../../src/server/env";
import { createD1, createKv, seedOwner } from "./helpers/d1";

// Stand-in for the WP6 workspace resolver: an X-Test-Owner header makes owner(c) return another workspace.
vi.mock("../../src/server/app/http", async (orig) => {
  const mod = await orig<typeof import("../../src/server/app/http")>();
  return {
    ...mod,
    owner: (c: Parameters<typeof mod.owner>[0]) => {
      const other = c.req.header("x-test-owner");
      const user = c.get("session").user;
      return other ? { ...user, id: other } : user;
    },
  };
});

const FORM_A = "frm_01JAAAAAAAAAAAAAAAAAAAAAAA";
const FORM_B = "frm_01JBBBBBBBBBBBBBBBBBBBBBBB";

function setup() {
  const { db, d1 } = createD1();
  const { kv, store } = createKv();
  const env = { DB: d1, CACHE: kv, ENVIRONMENT: "test", SECRET_KEY: "test-secret", APP_NAME: "WebfreeForm" } as unknown as Env;
  seedOwner(db, { user: "usr_a", form: FORM_A });
  seedOwner(db, { user: "usr_b", form: FORM_B });
  return { db, env, store };
}
const A = { id: "usr_a", plan: "free" };
const read = ["submissions:read"];

describe("key format (T44)", () => {
  it("is wff_live_ + 43 base62 + a 6-character CRC32 checksum", () => {
    const keys = new Set(Array.from({ length: 50 }, generateApiKey));
    expect(keys.size).toBe(50);
    for (const k of keys) {
      expect(k).toMatch(API_KEY_RE);
      expect(isWellFormedKey(k)).toBe(true);
      expect(k.slice(-6)).toBe(checksum(k.slice(9, 52)));
    }
  });
  it("rejects a key with one character changed", () => {
    const k = generateApiKey();
    const flipped = k.slice(0, 20) + (k[20] === "a" ? "b" : "a") + k.slice(21);
    expect(isWellFormedKey(flipped)).toBe(false);
    expect(isWellFormedKey(`${k}x`)).toBe(false);
    expect(isWellFormedKey("wff_live_short")).toBe(false);
  });
  it("uses the standard CRC32", () => {
    expect(crc32("123456789")).toBe(0xcbf43926);
  });
  it("finds keys in a query string, raw or percent-encoded", () => {
    const k = generateApiKey();
    expect(keysInQuery(`?api_key=${k}`)).toEqual([k]);
    expect(keysInQuery(`?x=${encodeURIComponent(`Bearer ${k}`)}`)).toEqual([k]);
    expect(keysInQuery("?form_id=frm_1&limit=5")).toEqual([]);
    expect(keysInQuery("?%E0%A4%A")).toEqual([]); // malformed escape does not throw
  });
});

describe("hashing", () => {
  it("is an HMAC under an HKDF subkey, not plain sha256", async () => {
    const k = generateApiKey();
    const h = await hashApiKey({ SECRET_KEY: "s1" }, k);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(await hashApiKey({ SECRET_KEY: "s1" }, k));
    expect(h).not.toBe(await hashApiKey({ SECRET_KEY: "s2" }, k));
    expect(h).not.toBe(await sha256Hex(k));
  });
});

describe("createApiKey", () => {
  it("stores only the hash and an 8-character display prefix, and returns the key once", async () => {
    const { db, env } = setup();
    const created = await createApiKey(env, A, { name: " Zapier ", scopes: ["submissions:read", "forms:read"] });
    expect(created.key).toMatch(API_KEY_RE);
    expect(created.apiKey).toMatchObject({ name: "Zapier", prefix: created.key.slice(0, 17), scopes: ["forms:read", "submissions:read"], formIds: null });
    const row = db.prepare(`SELECT * FROM api_keys WHERE id = ?`).get(created.apiKey.id) as Record<string, unknown>;
    expect(JSON.stringify(row)).not.toContain(created.key);
    expect(row.key_hash).toBe(await hashApiKey(env, created.key));
    expect(row.prefix).toBe(created.key.slice(0, 17));
    // Scopes are immutable after creation (D1 trigger).
    expect(() => db.prepare(`UPDATE api_keys SET scopes = '["submissions:write"]' WHERE id = ?`).run(created.apiKey.id)).toThrow(/immutable/);
  });
  it("needs submissions:read and known scopes", async () => {
    const { env } = setup();
    await expect(createApiKey(env, A, { name: "x", scopes: ["forms:read"] })).rejects.toThrow(/submissions:read/);
    await expect(createApiKey(env, A, { name: "x", scopes: ["submissions:read", "admin" as never] })).rejects.toBeInstanceOf(AppError);
  });
  it("limits forms to the owner's own, live forms", async () => {
    const { db, env } = setup();
    await expect(createApiKey(env, A, { name: "x", scopes: read, formIds: [FORM_B] })).rejects.toThrow(/no longer exists/);
    await expect(createApiKey(env, A, { name: "x", scopes: read, formIds: [] })).rejects.toThrow(/at least one form/);
    const ok = await createApiKey(env, A, { name: "x", scopes: read, formIds: [FORM_A, FORM_A] });
    expect(ok.apiKey.formIds).toEqual([FORM_A]);
    db.prepare(`UPDATE forms SET deleted_at = 1 WHERE id = ?`).run(FORM_A);
    await expect(createApiKey(env, A, { name: "x", scopes: read, formIds: [FORM_A] })).rejects.toThrow(/no longer exists/);
  });
  it("caps active keys at the plan limit (3 in early access); revoked and expired keys free a slot", async () => {
    const { db, env } = setup();
    const keys = [];
    for (let i = 0; i < 3; i++) keys.push(await createApiKey(env, A, { name: `k${i}`, scopes: read }));
    await expect(createApiKey(env, A, { name: "k4", scopes: read })).rejects.toMatchObject({ status: 409 });
    // Another owner's count is separate.
    await createApiKey(env, { id: "usr_b", plan: "free" }, { name: "b", scopes: read });
    await revokeApiKey(env, "usr_a", keys[0]!.apiKey.id);
    await createApiKey(env, A, { name: "k4", scopes: read });
    db.prepare(`UPDATE api_keys SET expires_at = 1 WHERE id = ?`).run(keys[1]!.apiKey.id);
    await createApiKey(env, A, { name: "k5", scopes: read });
  });
  it("sets an expiry from expiresInDays", async () => {
    const { env } = setup();
    const now = 1_700_000_000_000;
    const c = await createApiKey(env, A, { name: "x", scopes: read, expiresInDays: 30 }, now);
    expect(c.apiKey.expiresAt).toBe(now + 30 * 86_400_000);
  });
});

describe("list and revoke", () => {
  it("lists the owner's keys only, never the hash, and drops keys revoked over 30 days ago", async () => {
    const { db, env } = setup();
    const a = await createApiKey(env, A, { name: "a", scopes: read });
    const old = await createApiKey(env, A, { name: "old", scopes: read });
    await createApiKey(env, { id: "usr_b", plan: "free" }, { name: "b", scopes: read });
    db.prepare(`UPDATE api_keys SET revoked_at = ? WHERE id = ?`).run(Date.now() - 31 * 86_400_000, old.apiKey.id);
    const list = await listApiKeys(env, "usr_a");
    expect(list.map((k) => k.name)).toEqual(["a"]);
    expect(JSON.stringify(list)).not.toMatch(/key_hash|[0-9a-f]{64}/);
    await revokeApiKey(env, "usr_a", a.apiKey.id);
    expect((await listApiKeys(env, "usr_a"))[0]!.revokedAt).not.toBeNull();
  });
  it("answers 404 for another owner's key (T55)", async () => {
    const { env } = setup();
    const b = await createApiKey(env, { id: "usr_b", plan: "free" }, { name: "b", scopes: read });
    await expect(revokeApiKey(env, "usr_a", b.apiKey.id)).rejects.toMatchObject({ status: 404 });
    expect((await authenticateKey(env, b.key)).ok).toBe(true);
  });
});

describe("authenticateKey", () => {
  it("accepts a live key and caches it briefly", async () => {
    const { env, store } = setup();
    const c = await createApiKey(env, A, { name: "x", scopes: ["submissions:read", "submissions:write"], formIds: [FORM_A] });
    const r = await authenticateKey(env, c.key);
    expect(r).toEqual({ ok: true, key: { id: c.apiKey.id, ownerId: "usr_a", plan: "free", scopes: ["submissions:read", "submissions:write"], formIds: [FORM_A], expiresAt: null } });
    expect([...store.keys()].some((k) => k.startsWith("apikey:"))).toBe(true);
  });
  it("refuses revoked keys at once (revocation clears the cache)", async () => {
    const { env } = setup();
    const c = await createApiKey(env, A, { name: "x", scopes: read });
    expect((await authenticateKey(env, c.key)).ok).toBe(true);
    await revokeApiKey(env, "usr_a", c.apiKey.id);
    expect(await authenticateKey(env, c.key)).toEqual({ ok: false, reason: "revoked" });
  });
  it("refuses expired keys, unknown keys, and keys of deleted or blocked accounts", async () => {
    const { db, env } = setup();
    const now = Date.now();
    const exp = await createApiKey(env, A, { name: "x", scopes: read, expiresInDays: 1 }, now - 2 * 86_400_000);
    expect(await authenticateKey(env, exp.key, now)).toEqual({ ok: false, reason: "expired" });
    expect(await authenticateKey(env, generateApiKey())).toEqual({ ok: false, reason: "invalid" });
    expect(await authenticateKey(env, "not-a-key")).toEqual({ ok: false, reason: "invalid" });
    const b = await createApiKey(env, { id: "usr_b", plan: "free" }, { name: "b", scopes: read });
    db.prepare(`UPDATE users SET status = 'blocked' WHERE id = 'usr_b'`).run();
    expect((await authenticateKey(env, b.key)).ok).toBe(false);
  });
  it("revokeLeakedKey revokes by value", async () => {
    const { db, env } = setup();
    const c = await createApiKey(env, A, { name: "x", scopes: read });
    expect(await revokeLeakedKey(env, c.key)).toBe(true);
    expect(await revokeLeakedKey(env, c.key)).toBe(false);
    expect((db.prepare(`SELECT revoked_at FROM api_keys WHERE id = ?`).get(c.apiKey.id) as { revoked_at: number }).revoked_at).toBeGreaterThan(0);
  });
});

describe("dashboard routes", () => {
  function app(_env: Env, sessionUser = "usr_a") {
    const h = new Hono<AppEnv>();
    h.use("*", async (c, next) => {
      c.set("session", { id: "s", expiresAt: 0, createdAt: 0, user: { id: sessionUser, email: "a@example.test", name: null, plan: "free", role: "user" } });
      await next();
    });
    h.route("/", apiKeyRoutes);
    h.onError((err, c) => (err instanceof AppError ? c.json({ ok: false, error: err.message }, err.status) : c.json({ ok: false }, 500)));
    return h;
  }
  it("creates (201, key shown once), lists without the key, and revokes", async () => {
    const { env } = setup();
    const h = app(env);
    const res = await h.request("/api/app/api-keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "CRM", scopes: ["submissions:read"] }) }, env);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { key: string; apiKey: { id: string } };
    expect(body.key).toMatch(API_KEY_RE);
    const list = await (await h.request("/api/app/api-keys", {}, env)).json();
    expect(list).toMatchObject({ ok: true, maxKeys: 3, apiKeys: [{ name: "CRM" }] });
    expect(JSON.stringify(list)).not.toContain(body.key);
    expect((await h.request(`/api/app/api-keys/${body.apiKey.id}`, { method: "DELETE" }, env)).status).toBe(200);
    expect((await h.request(`/api/app/api-keys/key_nope`, { method: "DELETE" }, env)).status).toBe(404);
  });
  it("validates the body", async () => {
    const { env } = setup();
    const res = await app(env).request("/api/app/api-keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "", scopes: ["submissions:read"] }) }, env);
    expect(res.status).toBe(400);
  });
  it("refuses team members acting in someone else's workspace", async () => {
    const { env } = setup();
    const res = await app(env, "usr_b").request("/api/app/api-keys", { headers: { "X-Test-Owner": "usr_a" } }, env);
    expect(res.status).toBe(403);
  });
});
