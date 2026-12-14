/**
 * A rate-limited submission must never look like it went through: browsers get a page saying the message was not
 * sent and to send it again; JSON callers keep the usual error shape. One burst from a shared IP costs a minute,
 * not an hour.
 */
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Env } from "../../src/server/env";
import { handleSubmit } from "../../src/server/submit";
import { createKv } from "./helpers/d1";

function setup() {
  const { kv } = createKv();
  const env = {
    CACHE: kv,
    ENVIRONMENT: "production",
    SECRET_KEY: "test-secret-key",
    APP_NAME: "WebfreeForm",
    RL_SUBMIT_IP: { limit: async () => ({ success: false }) },
  } as unknown as Env;
  const app = new Hono<{ Bindings: Env }>();
  app.post("/submit", handleSubmit);
  const post = (headers: Record<string, string>) =>
    app.request(
      "https://api.example.test/submit",
      { method: "POST", body: "name=A&message=hi", headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "203.0.113.9", ...headers } },
      env,
    );
  return { env, kv, post };
}

describe("rate-limited submissions", () => {
  it("a plain HTML form post gets a page saying the message was not sent", async () => {
    const { post } = setup();
    const res = await post({ accept: "text/html,application/xhtml+xml,*/*;q=0.8", referer: "https://site.example/contact" });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    const html = await res.text();
    expect(html).toContain("Your message was not sent");
    expect(html).toContain("https://site.example/contact");
  });

  it("fetch and JSON callers keep the JSON error shape", async () => {
    const { post } = setup();
    const res = await post({ accept: "application/json" });
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ success: false });
  });

  it("the first burst only rejects; a second one within ten minutes blocks the IP for an hour", async () => {
    const { post } = setup();
    const first = await post({ accept: "application/json" });
    expect(first.headers.get("retry-after")).toBe("60");
    const second = await post({ accept: "application/json" });
    expect(second.headers.get("retry-after")).toBe("3600");
    const third = await post({ accept: "application/json" });
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toBe("3600");
  });
});
