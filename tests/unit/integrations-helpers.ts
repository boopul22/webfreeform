import { Hono } from "hono";
import { vi } from "vitest";
import { AppError } from "../../src/server/app/errors";
import type { AppEnv } from "../../src/server/app/http";
import { integrationRoutes } from "../../src/server/app/routes/integrations";
import type { Env, Job } from "../../src/server/env";
import { createD1, createKv, seedOwner } from "./helpers/d1";

/** Shared setup for the WP3 integration tests (not a test file itself). */

export type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;

/** Replace global fetch with a router; records every call (URL, method, headers, body). */
export function mockFetch(handler: Handler) {
  const calls: { url: string; method: string; headers: Record<string, string>; body: string; redirect?: string }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((v, k) => (headers[k] = v));
    calls.push({ url: url.href, method: init.method ?? "GET", headers, body: typeof init.body === "string" ? init.body : "", redirect: init.redirect });
    return handler(url, init);
  });
  vi.stubGlobal("fetch", fn);
  return { calls, fn };
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

/** DoH answers: every host resolves to the given IPv4 (public by default). */
export function doh(url: URL, ip = "93.184.216.34"): Response | null {
  if (url.hostname !== "cloudflare-dns.com") return null;
  const type = url.searchParams.get("type");
  if (type === "A") return json({ Status: 0, Answer: [{ type: 1, data: ip }] });
  return json({ Status: 0, Answer: [] });
}

export function setup(extra: Partial<Env> = {}) {
  const { db, d1 } = createD1();
  const { kv, store } = createKv();
  const jobs: Job[] = [];
  const env = {
    DB: d1,
    CACHE: kv,
    ENVIRONMENT: "test",
    SECRET_KEY: "test-secret-key-0123456789",
    APP_NAME: "WebfreeForm",
    MAIL_FROM: "notify@example.test",
    JOBS: { send: async (j: Job) => void jobs.push(j), sendBatch: async (b: { body: Job }[]) => void jobs.push(...b.map((x) => x.body)) },
    EMAIL: { send: vi.fn(async () => ({ messageId: "m1" })) },
    ...extra,
  } as unknown as Env;
  const { user, form } = seedOwner(db);
  return { db, env, jobs, kv: store, user, form };
}

export const TELEGRAM_ENV: Partial<Env> = {
  TELEGRAM_BOT_TOKEN: "123456:SECRET-TOKEN",
  TELEGRAM_BOT_USERNAME: "WffTestBot",
  TELEGRAM_WEBHOOK_SECRET: "hook_secret_abcdefghijklmnopqrstuvwxyz",
};

export const SHEETS_ENV: Partial<Env> = {
  GOOGLE_SHEETS_ENABLED: "true",
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  GOOGLE_PICKER_API_KEY: "picker-key",
  GOOGLE_PROJECT_NUMBER: "1234567890",
};

/** The dashboard integrations router with a fixed signed-in user. */
export function appFor(env: Env, userId = "usr_1", plan = "free") {
  const app = new Hono<AppEnv>()
    .use("*", async (c, next) => {
      c.set("session", { id: "ses_1", expiresAt: Date.now() + 3_600_000, user: { id: userId, email: `${userId}@example.test`, name: null, plan, role: "user" } });
      await next();
    })
    .route("/", integrationRoutes);
  app.onError((err, c) => {
    if (err instanceof AppError) return c.json({ ok: false, error: err.message, field: err.field }, err.status);
    throw err;
  });
  return (method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }, env);
}

export function insertSub(db: ReturnType<typeof setup>["db"], form: string, owner: string, id: string, fields: Record<string, string>, spam = false) {
  db.prepare(`INSERT INTO submissions (id, form_id, owner_id, created_at, expires_at, is_spam, fields) VALUES (?, ?, ?, ?, NULL, ?, ?)`).run(
    id,
    form,
    owner,
    1_765_000_000_000,
    spam ? 1 : 0,
    JSON.stringify(fields),
  );
}

export const GOLDEN = "@everyone <!channel> <@U1> [x](https://e) =1+1 <b>";
