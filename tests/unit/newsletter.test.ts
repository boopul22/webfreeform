import { afterEach, describe, expect, it, vi } from "vitest";
import { allowedOrigin, newsletterRoutes, validEmail } from "../../src/server/newsletter";
import type { Env } from "../../src/server/env";

const env = { ENVIRONMENT: "production", SITE_HOST: "webfreeform.com", APP_HOST: "app.webfreeform.com", MAILCHEAP_API_KEY: "test-key" } as unknown as Env;
const post = (body: unknown, headers: Record<string, string> = {}, e: Env = env) =>
  newsletterRoutes.request(
    "/newsletter/subscribe",
    { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://webfreeform.com", "CF-Connecting-IP": "203.0.113.9", ...headers }, body: JSON.stringify(body) },
    e,
  );

afterEach(() => vi.unstubAllGlobals());

describe("newsletter signup", () => {
  it("checks email and origin", () => {
    expect(validEmail(" a@b.co ")).toBe("a@b.co");
    expect(validEmail("nope")).toBeNull();
    expect(validEmail(42)).toBeNull();
    expect(allowedOrigin(env, "https://app.webfreeform.com")).toBe(true);
    expect(allowedOrigin(env, "https://evil.example")).toBe(false);
  });

  it("sends the signup to MailCheap with the key, tags and visitor IP", async () => {
    const fetchMock = vi.fn(async () => Response.json({ id: "c1", status: "pending", created: true }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await post({ email: "success@simulator.amazonses.com", placement: "account" });
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://news.bipul.online/api/v1/contacts");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(JSON.parse(init.body as string)).toEqual({
      newsletter: "free-tools",
      email: "success@simulator.amazonses.com",
      tags: ["webfreeform", "account"],
      source: "webfreeform",
      ip: "203.0.113.9",
    });
  });

  it("drops honeypot hits, bad emails and other origins without calling MailCheap", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await post({ email: "a@b.co", website: "spam" })).status).toBe(200);
    expect((await post({ email: "not-an-email" })).status).toBe(400);
    expect((await post({ email: "a@b.co" }, { Origin: "https://evil.example" })).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps MailCheap errors to the agreed messages", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 429 })));
    const slow = await post({ email: "a@b.co" });
    expect(slow.status).toBe(429);
    expect(((await slow.json()) as { message: string }).message).toBe("Please try again in a minute.");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    const down = await post({ email: "a@b.co" });
    expect(down.status).toBe(502);
    expect(((await down.json()) as { message: string }).message).toBe("Something went wrong, please try again later.");
  });

  it("answers 503 when the key is missing", async () => {
    const res = await post({ email: "a@b.co" }, {}, { ...env, MAILCHEAP_API_KEY: undefined } as Env);
    expect(res.status).toBe(503);
  });
});
