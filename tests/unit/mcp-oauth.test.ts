import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createApiKey } from "../../src/server/apikeys";
import type { Env } from "../../src/server/env";
import { exchangeRefresh, oauthHousekeeping, redirectMatches, redirectUriProblem, REFRESH_REUSE_GRACE_MS } from "../../src/server/oauth/core";
import { createD1, createKv, seedOwner } from "./helpers/d1";

// Session stand-in, as in team-router.test.ts: X-Test-User names the signed-in user.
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
const { mcpRoutes } = await import("../../src/server/mcp/routes");
const { oauthRoutes } = await import("../../src/server/oauth/routes");
const { v1Routes } = await import("../../src/server/v1/routes");

const API = "https://api.example.test";
const MCP = `${API}/mcp`;
const FORM_A = "frm_01JAAAAAAAAAAAAAAAAAAAAAAA";
const FORM_B = "frm_01JBBBBBBBBBBBBBBBBBBBBBBB";
const REDIRECT = "http://127.0.0.1:43210/callback";

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function pkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}

type Tokens = { access_token: string; refresh_token: string; expires_in: number; token_type: string; scope: string; error?: string };

function setup() {
  const { db, d1 } = createD1();
  const { kv, store } = createKv();
  const env = {
    DB: d1,
    CACHE: kv,
    JOBS: { send: async () => {} },
    ENVIRONMENT: "test",
    SECRET_KEY: "test-secret",
    APP_NAME: "WebfreeForm",
    API_HOST: "api.example.test",
    APP_ORIGIN: "https://app.example.test",
    SITE_ORIGIN: "https://example.test",
  } as unknown as Env;
  seedOwner(db, { user: "usr_a", form: FORM_A, email: "a@example.test" });
  seedOwner(db, { user: "usr_b", form: FORM_B, email: "b@example.test" });
  db.prepare(`INSERT INTO workspace_members (owner_id, user_id, role, created_at) VALUES ('usr_a', 'usr_b', 'admin', 1)`).run();
  const pub = new Hono<{ Bindings: Env }>().route("/mcp", mcpRoutes).route("/v1", v1Routes).route("/", oauthRoutes);
  const ctx = { waitUntil: (p: Promise<unknown>) => void p, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;

  const raw = (path: string, init: RequestInit = {}) => pub.request(`${API}${path}`, init, env, ctx);
  /** Dashboard API call as a signed-in user. */
  const app = (user: string, method: string, path: string, body?: unknown, ws?: string) => {
    const headers: Record<string, string> = { "x-test-user": user, "x-requested-with": "fetch", accept: "application/json" };
    if (ws) headers["x-workspace-id"] = ws;
    if (body !== undefined) headers["content-type"] = "application/json";
    return appApi.request(`https://app.example.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env, ctx);
  };
  const register = async (meta: Record<string, unknown> = {}, ip = "203.0.113.9") => {
    const res = await raw("/oauth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: JSON.stringify({ client_name: "Test client", redirect_uris: [REDIRECT], ...meta }),
    });
    return { res, body: (await res.json()) as Record<string, any> };
  };
  const authorize = (params: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]);
    return raw(`/oauth/authorize?${q}`, { redirect: "manual" });
  };
  const token = async (params: Record<string, string>) => {
    const res = await raw("/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params).toString() });
    return { res, body: (await res.json()) as Tokens };
  };
  let n = 0;
  const rpc = async (bearer: string | undefined, method: string, params?: unknown, path = "/mcp") => {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    if (bearer) headers.authorization = `Bearer ${bearer}`;
    const res = await raw(path, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, ...(params === undefined ? {} : { params }) }) });
    return { res, body: (await res.json()) as { result?: any; error?: { code: number; message: string } } };
  };

  /** Register, authorize, and (optionally) approve as `user`; returns the code and everything needed to redeem it. */
  const consent = async (o: { user?: string; scopes?: string[]; scope?: string; ws?: string; clientId?: string } = {}) => {
    const clientId = o.clientId ?? (await register()).body.client_id;
    const { verifier, challenge } = await pkce();
    const res = await authorize({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "st-123",
      scope: o.scope,
      resource: MCP,
    });
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.origin).toBe("https://app.example.test");
    expect(loc.pathname).toBe("/connect");
    const handle = loc.searchParams.get("request")!;
    const ok = await app(o.user ?? "usr_a", "POST", `/api/app/oauth/requests/${handle}/approve`, { scopes: o.scopes ?? ["forms:read", "submissions:read"] }, o.ws);
    expect(ok.status).toBe(200);
    const back = new URL(((await ok.json()) as { redirectTo: string }).redirectTo);
    return { clientId, verifier, handle, back, code: back.searchParams.get("code")! };
  };
  const connect = async (o: Parameters<typeof consent>[0] = {}) => {
    const c = await consent(o);
    const t = await token({ grant_type: "authorization_code", code: c.code, client_id: c.clientId, redirect_uri: REDIRECT, code_verifier: c.verifier, resource: MCP });
    expect(t.res.status).toBe(200);
    return { ...c, tokens: t.body };
  };
  return { db, env, store, raw, app, register, authorize, token, rpc, consent, connect };
}

describe("discovery", () => {
  it("serves protected resource metadata (root and /mcp suffix) and authorization server metadata", async () => {
    const { raw } = setup();
    for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
      const res = await raw(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      expect(await res.json()).toMatchObject({ resource: MCP, authorization_servers: [API], bearer_methods_supported: ["header"] });
    }
    const as = (await (await raw("/.well-known/oauth-authorization-server")).json()) as Record<string, unknown>;
    expect(as).toMatchObject({
      issuer: API,
      authorization_endpoint: `${API}/oauth/authorize`,
      token_endpoint: `${API}/oauth/token`,
      registration_endpoint: `${API}/oauth/register`,
      revocation_endpoint: `${API}/oauth/revoke`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      grant_types_supported: ["authorization_code", "refresh_token"],
    });
  });

  it("an unauthenticated POST /mcp gets 401 pointing at the resource metadata", async () => {
    const { rpc } = setup();
    const { res } = await rpc(undefined, "initialize", { protocolVersion: "2025-06-18" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(`Bearer realm="mcp", resource_metadata="${API}/.well-known/oauth-protected-resource"`);
    const bad = await rpc("wff_oat_nope", "ping");
    expect(bad.res.status).toBe(401);
    expect(bad.res.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });
});

describe("dynamic client registration", () => {
  it("accepts https, loopback http and desktop app schemes, and answers as a public client", async () => {
    const { register } = setup();
    const { res, body } = await register({
      redirect_uris: ["https://claude.ai/api/mcp/auth_callback", "http://localhost:3000/cb", "http://[::1]:9/x", "cursor://anysphere.cursor-mcp/oauth/callback", "vscode://vscode.github-authentication/did-authenticate"],
      token_endpoint_auth_method: "client_secret_post",
    });
    expect(res.status).toBe(201);
    expect(body.client_id).toMatch(/^wffc_/);
    expect(body.token_endpoint_auth_method).toBe("none");
    expect(body.client_secret).toBeUndefined();
  });

  it("refuses dangerous or malformed redirect URIs", async () => {
    const { register } = setup();
    for (const uri of [
      "javascript:alert(1)",
      "data:text/html,hi",
      "JavaScript://x/%0aalert(1)",
      "vbscript:x",
      "file:///etc/passwd",
      "http://evil.example/cb",
      "https://example.test/cb#frag",
      "https://user:pw@example.test/cb",
      "/relative",
      "",
    ]) {
      const { res, body } = await register({ redirect_uris: [uri] });
      expect(res.status, uri).toBe(400);
      expect(body.error).toBe("invalid_redirect_uri");
    }
    expect((await register({ redirect_uris: [] })).res.status).toBe(400);
    expect((await register({ grant_types: ["client_credentials"] })).body.error).toBe("invalid_client_metadata");
  });

  it("is rate limited per IP", async () => {
    const { register } = setup();
    for (let i = 0; i < 20; i++) expect((await register({}, "198.51.100.1")).res.status).toBe(201);
    const over = await register({}, "198.51.100.1");
    expect(over.res.status).toBe(429);
    expect((await register({}, "198.51.100.2")).res.status).toBe(201);
  });

  it("loopback redirects match on any port, everything else exactly", () => {
    expect(redirectUriProblem("http://127.0.0.1/cb")).toBeNull();
    expect(redirectMatches(["http://127.0.0.1/cb"], "http://127.0.0.1:5555/cb")).toBe(true);
    expect(redirectMatches(["http://127.0.0.1/cb"], "http://127.0.0.1:5555/other")).toBe(false);
    expect(redirectMatches(["http://127.0.0.1/cb"], "http://localhost:5555/cb")).toBe(false);
    expect(redirectMatches(["https://a.test/cb"], "https://a.test:444/cb")).toBe(false);
    expect(redirectMatches(["https://a.test/cb"], "https://a.test/cb?x=1")).toBe(false);
  });
});

describe("authorize", () => {
  it("never redirects to an unregistered address and shows errors instead of redirecting", async () => {
    const { register, authorize } = setup();
    const { body } = await register();
    const { challenge } = await pkce();
    const base = { response_type: "code", client_id: body.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256" };
    const cases: Record<string, string | undefined>[] = [
      { ...base, client_id: "wffc_unknownunknownunknownunknown" },
      { ...base, redirect_uri: "https://evil.example/cb" },
      { ...base, redirect_uri: undefined },
      { ...base, code_challenge_method: "plain" },
      { ...base, code_challenge: undefined },
      { ...base, response_type: "token" },
      { ...base, resource: "https://other.example/mcp" },
    ];
    for (const params of cases) {
      const res = await authorize(params);
      expect(res.status, JSON.stringify(params)).toBe(400);
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("content-type")).toMatch(/text\/html/);
    }
    // A different loopback port is fine (RFC 8252).
    const ok = await authorize({ ...base, redirect_uri: "http://127.0.0.1:50000/callback" });
    expect(ok.status).toBe(302);
  });

  it("the consent page data names the client, the redirect host and the user's own workspace", async () => {
    const { register, authorize, app } = setup();
    const { body } = await register({ client_name: "Claude\u202e evil" });
    const { challenge } = await pkce();
    const res = await authorize({ response_type: "code", client_id: body.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", scope: "submissions:write openid" });
    const handle = new URL(res.headers.get("location")!).searchParams.get("request")!;
    const info = (await (await app("usr_b", "GET", `/api/app/oauth/requests/${handle}`, undefined, "usr_a")).json()) as { request: any };
    expect(info.request).toMatchObject({
      clientName: "Claude evil",
      redirect: { kind: "loopback", host: "127.0.0.1:43210" },
      requestedScopes: ["submissions:read", "submissions:write"],
      canApprove: true,
    });
    expect((await app("usr_a", "GET", `/api/app/oauth/requests/not-a-handle`)).status).toBe(404);
    expect((await app("usr_a", "GET", `/api/app/oauth/requests/${"x".repeat(43)}`)).status).toBe(410);
  });

  it("deny sends access_denied back with the state, and the request can't be approved afterwards", async () => {
    const { register, authorize, app } = setup();
    const { body } = await register();
    const { challenge } = await pkce();
    const res = await authorize({ response_type: "code", client_id: body.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", state: "abc" });
    const handle = new URL(res.headers.get("location")!).searchParams.get("request")!;
    const deny = (await (await app("usr_a", "POST", `/api/app/oauth/requests/${handle}/deny`)).json()) as { redirectTo: string };
    const back = new URL(deny.redirectTo);
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("state")).toBe("abc");
    expect((await app("usr_a", "POST", `/api/app/oauth/requests/${handle}/approve`, { scopes: ["submissions:read"] })).status).toBe(410);
  });

  it("approve needs a signed-in user and a same-origin JSON request", async () => {
    const { register, authorize, env } = setup();
    const { body } = await register();
    const { challenge } = await pkce();
    const res = await authorize({ response_type: "code", client_id: body.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256" });
    const handle = new URL(res.headers.get("location")!).searchParams.get("request")!;
    const path = `https://app.example.test/api/app/oauth/requests/${handle}/approve`;
    const anon = await appApi.request(path, { method: "POST", headers: { "x-requested-with": "fetch", "content-type": "application/json" }, body: '{"scopes":[]}' }, env);
    expect(anon.status).toBe(401);
    const crossSite = await appApi.request(
      path,
      { method: "POST", headers: { "x-test-user": "usr_a", origin: "https://evil.example", "content-type": "application/json" }, body: '{"scopes":[]}' },
      env,
    );
    expect(crossSite.status).toBe(403);
    const formPost = await appApi.request(
      path,
      { method: "POST", headers: { "x-test-user": "usr_a", "x-requested-with": "fetch", "content-type": "application/x-www-form-urlencoded" }, body: "scopes=x" },
      env,
    );
    expect(formPost.status).toBe(403);
  });
});

describe("token endpoint", () => {
  it("full flow: code + PKCE gives tokens that work on /mcp and return state and iss", async () => {
    const { connect, rpc } = setup();
    const { back, tokens } = await connect();
    expect(back.searchParams.get("state")).toBe("st-123");
    expect(back.searchParams.get("iss")).toBe(API);
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "forms:read submissions:read" });
    expect(tokens.access_token).toMatch(/^wff_oat_/);
    expect(tokens.refresh_token).toMatch(/^wff_ort_/);
    const list = await rpc(tokens.access_token, "tools/call", { name: "list_forms", arguments: {} });
    expect(list.res.status).toBe(200);
    expect(list.body.result.structuredContent.data.map((f: { form_id: string }) => f.form_id)).toEqual([FORM_A]);
  });

  it("refuses a wrong PKCE verifier, and the code is then spent", async () => {
    const { consent, token } = setup();
    const c = await consent();
    const wrong = await token({ grant_type: "authorization_code", code: c.code, client_id: c.clientId, redirect_uri: REDIRECT, code_verifier: "a".repeat(64) });
    expect(wrong.res.status).toBe(400);
    expect(wrong.body.error).toBe("invalid_grant");
    const right = await token({ grant_type: "authorization_code", code: c.code, client_id: c.clientId, redirect_uri: REDIRECT, code_verifier: c.verifier });
    expect(right.body.error).toBe("invalid_grant");
    const missing = await token({ grant_type: "authorization_code", code: c.code, client_id: c.clientId, redirect_uri: REDIRECT });
    expect(missing.body.error).toBe("invalid_request");
  });

  it("refuses a different redirect_uri or client at the token step", async () => {
    const { consent, token, register } = setup();
    const c = await consent();
    const wrong = await token({ grant_type: "authorization_code", code: c.code, client_id: c.clientId, redirect_uri: "http://127.0.0.1:1/other", code_verifier: c.verifier });
    expect(wrong.body.error).toBe("invalid_grant");
    const c2 = await consent();
    const other = (await register()).body.client_id;
    expect((await token({ grant_type: "authorization_code", code: c2.code, client_id: other, redirect_uri: REDIRECT, code_verifier: c2.verifier })).body.error).toBe("invalid_grant");
    expect((await token({ grant_type: "authorization_code", code: c2.code, client_id: "wffc_nobodynobodynobodynobody", redirect_uri: REDIRECT, code_verifier: c2.verifier })).res.status).toBe(401);
  });

  it("a reused code is refused and ends the connection made with it", async () => {
    const { connect, token, rpc } = setup();
    const c = await connect();
    expect((await rpc(c.tokens.access_token, "ping")).res.status).toBe(200);
    const again = await token({ grant_type: "authorization_code", code: c.code, client_id: c.clientId, redirect_uri: REDIRECT, code_verifier: c.verifier });
    expect(again.body.error).toBe("invalid_grant");
    expect((await rpc(c.tokens.access_token, "ping")).res.status).toBe(401);
    expect((await token({ grant_type: "refresh_token", refresh_token: c.tokens.refresh_token, client_id: c.clientId })).body.error).toBe("invalid_grant");
  });

  it("rotates refresh tokens: the old one is refused, the new pair works", async () => {
    const { connect, token, rpc } = setup();
    const c = await connect();
    const r1 = await token({ grant_type: "refresh_token", refresh_token: c.tokens.refresh_token, client_id: c.clientId });
    expect(r1.res.status).toBe(200);
    expect(r1.body.refresh_token).not.toBe(c.tokens.refresh_token);
    const old = await token({ grant_type: "refresh_token", refresh_token: c.tokens.refresh_token, client_id: c.clientId });
    expect(old.body.error).toBe("invalid_grant");
    // Inside the race window the connection survives.
    expect((await rpc(r1.body.access_token, "ping")).res.status).toBe(200);
    const r2 = await token({ grant_type: "refresh_token", refresh_token: r1.body.refresh_token, client_id: c.clientId });
    expect(r2.res.status).toBe(200);
  });

  it("replaying a rotated refresh token after the grace window ends the connection", async () => {
    const { connect, env, rpc } = setup();
    const c = await connect();
    const now = Date.now();
    const fresh = await exchangeRefresh(env, { token: c.tokens.refresh_token, clientId: c.clientId, resource: null }, now);
    await expect(exchangeRefresh(env, { token: c.tokens.refresh_token, clientId: c.clientId, resource: null }, now + REFRESH_REUSE_GRACE_MS + 1)).rejects.toThrow();
    expect((await rpc(fresh.access_token, "ping")).res.status).toBe(401);
  });

  it("revocation endpoint: a refresh token ends the connection", async () => {
    const { connect, raw, rpc } = setup();
    const c = await connect();
    const res = await raw("/oauth/revoke", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `token=${c.tokens.refresh_token}&client_id=${c.clientId}` });
    expect(res.status).toBe(200);
    expect((await rpc(c.tokens.access_token, "ping")).res.status).toBe(401);
  });
});

describe("OAuth tokens on /mcp behave like API keys", () => {
  it("scopes chosen on the consent page limit the tools", async () => {
    const { connect, rpc } = setup();
    const { tokens } = await connect({ scope: "forms:read submissions:read submissions:write", scopes: ["submissions:read"] });
    expect(tokens.scope).toBe("submissions:read");
    const names = (await rpc(tokens.access_token, "tools/list")).body.result.tools.map((t: { name: string }) => t.name);
    expect(names).not.toContain("list_forms");
    expect(names).not.toContain("create_submission");
    const denied = await rpc(tokens.access_token, "tools/call", { name: "create_submission", arguments: { form_id: FORM_A, fields: { a: 1 } } });
    expect(denied.body.result.isError).toBe(true);
    expect(denied.body.result.content[0].text).toMatch(/submissions:write/);
  });

  it("a team admin who approves connects their OWN workspace, never the team's", async () => {
    const { connect, rpc, app } = setup();
    const { tokens } = await connect({ user: "usr_b", ws: "usr_a" });
    const list = await rpc(tokens.access_token, "tools/call", { name: "list_forms", arguments: {} });
    expect(list.body.result.structuredContent.data.map((f: { form_id: string }) => f.form_id)).toEqual([FORM_B]);
    const other = await rpc(tokens.access_token, "tools/call", { name: "list_submissions", arguments: { form_id: FORM_A } });
    expect(other.body.result.isError).toBe(true);
    // The team's connected apps are the owner's business only.
    expect((await app("usr_b", "GET", "/api/app/connected-apps", undefined, "usr_a")).status).toBe(403);
  });

  it("disconnecting in the dashboard revokes the grant: /mcp answers 401 at once", async () => {
    const { connect, rpc, app } = setup();
    const { tokens } = await connect();
    const list = (await (await app("usr_a", "GET", "/api/app/connected-apps")).json()) as { apps: { id: string; name: string; scopes: string[] }[] };
    expect(list.apps).toHaveLength(1);
    expect(list.apps[0]).toMatchObject({ name: "Test client", scopes: ["forms:read", "submissions:read"] });
    // Someone else can't disconnect it.
    expect((await app("usr_b", "DELETE", `/api/app/connected-apps/${list.apps[0]!.id}`)).status).toBe(404);
    expect((await rpc(tokens.access_token, "ping")).res.status).toBe(200); // cached now
    expect((await app("usr_a", "DELETE", `/api/app/connected-apps/${list.apps[0]!.id}`)).status).toBe(200);
    const after = await rpc(tokens.access_token, "ping");
    expect(after.res.status).toBe(401);
    expect(after.res.headers.get("www-authenticate")).toContain("resource_metadata=");
    expect(((await (await app("usr_a", "GET", "/api/app/connected-apps")).json()) as { apps: unknown[] }).apps).toHaveLength(0);
  });

  it("access tokens are refused on /v1, and grants never show up as API keys", async () => {
    const { connect, raw, app } = setup();
    const { tokens } = await connect();
    const v1 = await raw("/v1/forms", { headers: { authorization: `Bearer ${tokens.access_token}` } });
    expect(v1.status).toBe(401);
    const keys = (await (await app("usr_a", "GET", "/api/app/api-keys")).json()) as { apiKeys: unknown[] };
    expect(keys.apiKeys).toHaveLength(0);
  });

  it("API keys keep working on /mcp, and grants don't count against the key limit", async () => {
    const { env, connect, rpc } = setup();
    await connect();
    const keys = [];
    for (let i = 0; i < 3; i++) keys.push((await createApiKey(env, { id: "usr_a", plan: "free" }, { name: `k${i}`, scopes: ["submissions:read", "forms:read"] })).key);
    const res = await rpc(keys[0], "tools/call", { name: "list_forms", arguments: {} });
    expect(res.res.status).toBe(200);
    expect(res.body.result.structuredContent.data).toHaveLength(1);
  });

  it("re-approving the same client replaces its earlier connection", async () => {
    const { connect, rpc, app } = setup();
    const first = await connect();
    const second = await connect({ clientId: first.clientId });
    expect((await rpc(first.tokens.access_token, "ping")).res.status).toBe(401);
    expect((await rpc(second.tokens.access_token, "ping")).res.status).toBe(200);
    expect(((await (await app("usr_a", "GET", "/api/app/connected-apps")).json()) as { apps: unknown[] }).apps).toHaveLength(1);
  });

  it("housekeeping ends connections whose refresh tokens are gone and forgets unused clients", async () => {
    const { connect, register, db, env } = setup();
    await connect();
    await register();
    const later = Date.now() + 61 * 86_400_000;
    await oauthHousekeeping(env, later);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM api_keys WHERE kind = 'oauth' AND revoked_at IS NULL`).get()).toEqual({ n: 0 });
    expect(db.prepare(`SELECT COUNT(*) AS n FROM oauth_clients WHERE authorized_at IS NULL`).get()).toEqual({ n: 0 });
    expect(db.prepare(`SELECT COUNT(*) AS n FROM oauth_clients`).get()).toEqual({ n: 1 });
  });
});

describe("security review hardening", () => {
  it("made-up tokens are refused without a database read or a cache write", async () => {
    const { connect, rpc, env, store } = setup();
    const { tokens } = await connect();
    expect(tokens.access_token).toMatch(/^wff_oat_[A-Za-z0-9_-]{35}[0-9a-f]{8}$/);
    const before = store.size;
    const spy = vi.spyOn(env.DB, "prepare");
    const fake = `wff_oat_${"A".repeat(43)}`;
    expect((await rpc(fake, "tools/list")).res.status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
    expect(store.size).toBe(before);
    // A real token with one character changed fails the tag check too.
    const flipped = tokens.access_token.slice(0, 10) + (tokens.access_token[10] === "a" ? "b" : "a") + tokens.access_token.slice(11);
    expect((await rpc(flipped, "tools/list")).res.status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect((await rpc(tokens.access_token, "tools/list")).res.status).toBe(200);
  });

  it("only known or reverse-domain app schemes, and never our own hosts", () => {
    for (const ok of ["cursor://anysphere/cb", "vscode://cb", "com.example.app:/cb", "https://claude.ai/api/mcp/auth_callback"]) expect(redirectUriProblem(ok)).toBeNull();
    for (const bad of ["search-ms:query=x", "ms-officecmd:x", "itms-services://x", "javascript:alert(1)", "myapp://cb"]) expect(redirectUriProblem(bad)).not.toBeNull();
    expect(redirectUriProblem("https://app.example.test/cb", ["app.example.test"])).not.toBeNull();
    expect(redirectUriProblem("https://APP.example.test/cb", ["app.example.test"])).not.toBeNull();
  });

  it("refuses our own hosts at registration, but accepts clients named after the server", async () => {
    const { register } = setup();
    expect((await register({ redirect_uris: ["https://api.example.test/cb"] })).res.status).toBe(400);
    // Claude Code registers as "Claude Code (<server name>)" with a localhost callback.
    const cc = await register({ client_name: "Claude Code (webfreeform)", redirect_uris: ["http://localhost:51234/callback"] });
    expect(cc.res.status).toBe(201);
  });
});
