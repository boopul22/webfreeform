import { describe, expect, it, vi } from "vitest";
import type { Env } from "../../src/server/env";
import { createD1, createKv, seedOwner } from "./helpers/d1";

// The real Better Auth session needs cookies and a full auth setup; here an X-Test-User header names the
// signed-in user and the account's deleted_at comes from D1, exactly as getSessionState reads it.
vi.mock("../../src/server/auth/session", async (orig) => {
  const mod = await orig<typeof import("../../src/server/auth/session")>();
  return {
    ...mod,
    getSessionState: async (req: Request, env: Env) => {
      const id = req.headers.get("x-test-user");
      if (!id) return null;
      const u = await env.DB.prepare(`SELECT id, email, name, plan, deleted_at FROM users WHERE id = ?1`)
        .bind(id)
        .first<{ id: string; email: string; name: string; plan: string; deleted_at: number | null }>();
      if (!u) return null;
      return {
        session: { id: `ses_${id}`, expiresAt: Date.now() + 1e6, user: { id: u.id, email: u.email, name: u.name || null, plan: u.plan, role: "user" } },
        deletedAt: u.deleted_at,
      };
    },
  };
});

const { appApi } = await import("../../src/server/app/router");

function setup() {
  const { db, d1 } = createD1();
  const { kv } = createKv();
  const env = {
    DB: d1,
    CACHE: kv,
    ENVIRONMENT: "development",
    SECRET_KEY: "test-secret-key",
    APP_NAME: "WebfreeForm",
    MAIL_FROM: "notifications@notify.example.test",
  } as unknown as Env;
  seedOwner(db, { user: "usr_owner", form: "frm_owner", email: "owner@example.test" });
  seedOwner(db, { user: "usr_bob", form: "frm_bob", email: "bob@example.test" });
  seedOwner(db, { user: "usr_eve", form: "frm_eve", email: "eve@example.test" });
  db.prepare(`INSERT INTO workspace_members (owner_id, user_id, role, created_at) VALUES ('usr_owner', 'usr_bob', 'member', 1)`).run();
  const call = (user: string, method: string, path: string, opts: { ws?: string; body?: unknown } = {}) => {
    const headers: Record<string, string> = { "x-test-user": user, "x-requested-with": "fetch", accept: "application/json" };
    if (opts.ws) headers["x-workspace-id"] = opts.ws;
    if (opts.body !== undefined) headers["content-type"] = "application/json";
    return appApi.request(`http://app.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }, env);
  };
  return { db, env, call };
}

describe("dashboard API with teams", () => {
  it("a member reads the owner's forms and submissions but can't change them", async () => {
    const { call } = setup();
    const list = (await (await call("usr_bob", "GET", "/api/app/forms", { ws: "usr_owner" })).json()) as { forms: { id: string }[] };
    expect(list.forms.map((f) => f.id)).toEqual(["frm_owner"]);
    expect((await call("usr_bob", "GET", "/api/app/forms/frm_owner", { ws: "usr_owner" })).status).toBe(200);
    expect((await call("usr_bob", "GET", "/api/app/forms/frm_owner/submissions", { ws: "usr_owner" })).status).toBe(200);
    const create = await call("usr_bob", "POST", "/api/app/forms", { ws: "usr_owner", body: { name: "X", recipientIds: [] } });
    expect(create.status).toBe(403);
    expect((await call("usr_bob", "PUT", "/api/app/forms/frm_owner/status", { ws: "usr_owner", body: { paused: true } })).status).toBe(403);
    expect((await call("usr_bob", "GET", "/api/app/emails", { ws: "usr_owner" })).status).toBe(403);
    expect((await call("usr_bob", "GET", "/api/app/api-keys", { ws: "usr_owner" })).status).toBe(403);
    expect((await call("usr_bob", "GET", "/api/app/forms/frm_owner/integrations", { ws: "usr_owner" })).status).toBe(403);
    expect((await call("usr_bob", "POST", "/api/app/team/invites", { ws: "usr_owner", body: { email: "x@example.test", role: "admin" } })).status).toBe(403);
  });

  it("an admin changes forms but not the team or API keys", async () => {
    const { db, call } = setup();
    db.prepare(`UPDATE workspace_members SET role = 'admin'`).run();
    expect((await call("usr_bob", "PUT", "/api/app/forms/frm_owner/status", { ws: "usr_owner", body: { paused: true } })).status).toBe(200);
    expect(db.prepare(`SELECT status FROM forms WHERE id = 'frm_owner'`).get()).toEqual({ status: "paused" });
    expect((await call("usr_bob", "GET", "/api/app/emails", { ws: "usr_owner" })).status).toBe(200);
    expect((await call("usr_bob", "PATCH", "/api/app/team", { ws: "usr_owner", body: { workspaceName: "Mine now" } })).status).toBe(403);
    expect((await call("usr_bob", "GET", "/api/app/api-keys", { ws: "usr_owner" })).status).toBe(403);
    expect((await call("usr_bob", "POST", "/api/app/account/delete", { ws: "usr_owner", body: { confirmEmail: "owner@example.test" } })).status).toBe(400);
    expect(db.prepare(`SELECT deleted_at FROM users WHERE id = 'usr_owner'`).get()).toEqual({ deleted_at: null });
  });

  it("a workspace id without membership falls back to the user's own data (no cross-tenant access)", async () => {
    const { call } = setup();
    const list = (await (await call("usr_eve", "GET", "/api/app/forms", { ws: "usr_owner" })).json()) as { forms: { id: string }[] };
    expect(list.forms.map((f) => f.id)).toEqual(["frm_eve"]);
    expect((await call("usr_eve", "GET", "/api/app/forms/frm_owner", { ws: "usr_owner" })).status).toBe(404);
    expect((await call("usr_eve", "GET", "/api/app/forms/frm_owner")).status).toBe(404);
    // A member acting in their own workspace sees only their own forms.
    const own = (await (await call("usr_bob", "GET", "/api/app/forms")).json()) as { forms: { id: string }[] };
    expect(own.forms.map((f) => f.id)).toEqual(["frm_bob"]);
  });

  it("/me shows the signed-in user with the workspace's plan and role; profile edits stay personal", async () => {
    const { db, call } = setup();
    const me = (await (await call("usr_bob", "GET", "/api/app/me", { ws: "usr_owner" })).json()) as {
      user: { email: string };
      workspace: { ownerId: string; role: string; others: { ownerId: string }[] };
    };
    expect(me.user.email).toBe("bob@example.test");
    expect(me.workspace).toMatchObject({ ownerId: "usr_owner", role: "member", others: [{ ownerId: "usr_bob" }] });
    expect((await call("usr_bob", "PATCH", "/api/app/account", { ws: "usr_owner", body: { name: "Bob" } })).status).toBe(200);
    expect(db.prepare(`SELECT id, name FROM users WHERE id IN ('usr_owner', 'usr_bob') ORDER BY id`).all()).toEqual([
      { id: "usr_bob", name: "Bob" },
      { id: "usr_owner", name: "Owner" },
    ]);
    const prefs = await call("usr_bob", "PATCH", "/api/app/preferences", { ws: "usr_owner", body: { timezone: "Europe/London", monthlyReport: false } });
    expect(await prefs.json()).toEqual({ ok: true, preferences: { timezone: "Europe/London", monthlyReport: false, quotaAlerts: true } });
    expect(db.prepare(`SELECT user_id FROM user_preferences`).all()).toEqual([{ user_id: "usr_bob" }]);
  });

  it("a member can leave, and is then back in their own workspace", async () => {
    const { call } = setup();
    expect((await call("usr_bob", "DELETE", "/api/app/team/members/usr_owner", { ws: "usr_owner" })).status).toBe(400);
    expect((await call("usr_bob", "DELETE", "/api/app/team/members/usr_bob", { ws: "usr_owner" })).status).toBe(200);
    const me = (await (await call("usr_bob", "GET", "/api/app/me", { ws: "usr_owner" })).json()) as { workspace: { ownerId: string } };
    expect(me.workspace.ownerId).toBe("usr_bob");
  });

  it("an account waiting for deletion only reaches the restore route, which brings it back", async () => {
    const { db, call } = setup();
    expect((await call("usr_eve", "POST", "/api/app/account/delete", { body: { confirmEmail: "eve@example.test" } })).status).toBe(200);
    const me = await call("usr_eve", "GET", "/api/app/me");
    expect(me.status).toBe(410);
    expect(((await me.json()) as { error: string }).error).toMatch(/^This account is set to be deleted on \d{1,2} \w+ \d{4}\.$/);
    expect((await call("usr_eve", "GET", "/api/app/forms")).status).toBe(410);
    expect((await call("usr_eve", "POST", "/api/app/account/restore")).status).toBe(200);
    expect(db.prepare(`SELECT deleted_at FROM users WHERE id = 'usr_eve'`).get()).toEqual({ deleted_at: null });
    expect((await call("usr_eve", "GET", "/api/app/me")).status).toBe(200);
  });

  it("restore is refused once the grace period is over", async () => {
    const { db, call } = setup();
    db.prepare(`UPDATE users SET deleted_at = ? WHERE id = 'usr_eve'`).run(Date.now() - 29 * 86_400_000);
    expect((await call("usr_eve", "GET", "/api/app/me")).status).toBe(410);
    db.prepare(`UPDATE users SET deleted_at = ? WHERE id = 'usr_eve'`).run(Date.now() - 31 * 86_400_000);
    const res = await call("usr_eve", "POST", "/api/app/account/restore");
    expect(res.status).toBe(410);
    expect(db.prepare(`SELECT deleted_at FROM users WHERE id = 'usr_eve'`).get()).not.toEqual({ deleted_at: null });
  });
});
