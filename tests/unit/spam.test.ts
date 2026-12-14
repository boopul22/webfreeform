import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../../src/server/env";
import {
  BLOCKED_EMAIL_KV_KEY,
  blockedDomainOf,
  blockedEmailDomains,
  checkSpam,
  checkSubmissionSpam,
  honeypotTripped,
  isBlockedEmail,
  resetBlockedDomainCache,
  takeElapsed,
} from "../../src/server/spam";
import { createD1, createKv } from "./helpers/d1";

function setup() {
  const { db, d1 } = createD1();
  const { kv, store, puts } = createKv();
  const env = { DB: d1, CACHE: kv } as unknown as Pick<Env, "DB" | "CACHE">;
  return { db, env, store, puts };
}

beforeEach(() => resetBlockedDomainCache());

describe("checkSpam basic", () => {
  it("passes ordinary messages", () => {
    expect(checkSpam({ name: "Ada", message: "Hello, see https://example.com" })).toBeNull();
  });
  it("flags more than three links", () => {
    expect(checkSpam({ m: "http://a http://b https://c https://d" })).toBe("links:4");
  });
  it("flags keywords case-insensitively", () => {
    expect(checkSpam({ m: "Best CASINO bonus" })).toBe("keyword:casino");
  });
  it("does not apply the strict rules", () => {
    expect(checkSpam({ name: "http://spam.example", message: "BUY NOW THIS IS THE BEST OFFER EVER" }, "basic", { elapsedMs: 10 })).toBeNull();
  });
});

describe("checkSpam strict", () => {
  const strict = (fields: Record<string, string>, elapsedMs?: number | null) => checkSpam(fields, "strict", { elapsedMs });

  it("passes a normal contact message", () => {
    expect(strict({ name: "Ada Lovelace", email: "ada@example.com", message: "Hi, could you send me a quote for the kitchen? See https://example.com/plan" }, 45_000)).toBeNull();
  });
  it("allows one link but flags two", () => {
    expect(strict({ m: "https://a.example" })).toBeNull();
    expect(strict({ m: "https://a.example https://b.example" })).toBe("links:2");
  });
  it("flags any link in a name field", () => {
    expect(strict({ name: "Visit www.cheap.example" })).toBe("name_link");
    expect(strict({ first_name: "bestdeals.ru" })).toBe("name_link");
    expect(strict({ "Full Name": "<a href=x>me</a>" })).toBe("name_link");
    expect(strict({ name: "Jean-Luc O'Neil" })).toBeNull();
    // Not a name field: a site URL in "website" is fine.
    expect(strict({ website: "www.example.com" })).toBeNull();
  });
  it("flags Latin and Cyrillic mixed inside a word, or Cyrillic next to CJK", () => {
    expect(strict({ m: "Get frее money" })).toBe("script_mix"); // Cyrillic е
    expect(strict({ m: "Привет 你好" })).toBe("script_mix");
    expect(strict({ m: "Здравствуйте, нужна консультация" })).toBeNull(); // plain Russian is fine
    expect(strict({ m: "Hello, Привет" })).toBeNull(); // separate words in two scripts are fine
    expect(strict({ m: "你好，我想咨询一下" })).toBeNull();
  });
  it("flags shouting but not short capitals", () => {
    expect(strict({ m: "BUY CHEAP WATCHES TODAY ONLY FROM US" })).toBe("all_caps");
    expect(strict({ m: "OK" })).toBeNull();
    expect(strict({ company: "IBM UK LTD", m: "We would like a demo next week, please." })).toBeNull();
  });
  it("flags long runs of one character", () => {
    expect(strict({ m: "heyyyyyyyyyy there" })).toBe("repeated_chars");
    expect(strict({ m: "!!!!!!!!!!!" })).toBe("repeated_chars");
    expect(strict({ m: "Budget 100000000" })).toBeNull(); // digits don't count
    expect(strict({ m: "----------" })).toBeNull(); // separators don't count
  });
  it("flags a submit under 3 seconds, ignores unknown timing", () => {
    expect(strict({ m: "hi" }, 1200)).toBe("too_fast");
    expect(strict({ m: "hi" }, 3000)).toBeNull();
    expect(strict({ m: "hi" }, null)).toBeNull();
    expect(strict({ m: "hi" })).toBeNull();
  });
});

describe("takeElapsed", () => {
  it("reads whole milliseconds and removes the field", () => {
    const f: Record<string, string> = { _t: "4200", m: "x" };
    expect(takeElapsed(f)).toBe(4200);
    expect(f).toEqual({ m: "x" });
  });
  it("treats junk as unknown but still removes it", () => {
    const f: Record<string, string> = { _t: "-5", m: "x" };
    expect(takeElapsed(f)).toBeNull();
    expect("_t" in f).toBe(false);
    expect(takeElapsed({ m: "x" })).toBeNull();
  });
});

describe("blocked email domains", () => {
  it("matches the domain, parent domains and TLD entries", () => {
    const set = new Set(["mailinator.com", ".zip"]);
    expect(blockedDomainOf("a@mailinator.com", set)).toBe("mailinator.com");
    expect(blockedDomainOf("a@eu.MAILINATOR.com", set)).toBe("mailinator.com");
    expect(blockedDomainOf("a@foo.zip", set)).toBe(".zip");
    expect(blockedDomainOf("a@notmailinator.com", set)).toBeNull();
    expect(blockedDomainOf("not-an-email", set)).toBeNull();
  });
  it("loads the D1 list once into KV, merged with the built-in list", async () => {
    const { db, env, store, puts } = setup();
    db.prepare(`INSERT INTO blocked_domains (kind, domain, created_at) VALUES ('email', 'Spam.Example', 0), ('site', 'site.example', 0)`).run();
    const set = await blockedEmailDomains(env);
    expect(set.has("spam.example")).toBe(true);
    expect(set.has("site.example")).toBe(false);
    expect(set.has("mailinator.com")).toBe(true);
    expect(JSON.parse(store.get(BLOCKED_EMAIL_KV_KEY)!)).toEqual(["spam.example"]);
    expect(puts[0]!.opts).toEqual({ expirationTtl: 3600 });
    // Second call within 5 min: memory, no new KV write.
    await blockedEmailDomains(env);
    expect(puts).toHaveLength(1);
  });
  it("reads KV before D1", async () => {
    const { env, store } = setup();
    store.set(BLOCKED_EMAIL_KV_KEY, JSON.stringify(["kv-only.example"]));
    expect(await isBlockedEmail(env, "x@kv-only.example")).toBe(true);
  });
  it("falls back to the built-in list when storage fails", async () => {
    const env = {
      CACHE: { get: vi.fn().mockRejectedValue(new Error("kv down")) },
      DB: {},
    } as unknown as Pick<Env, "DB" | "CACHE">;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await isBlockedEmail(env, "x@yopmail.com")).toBe(true);
    expect(await isBlockedEmail(env, "x@example.com")).toBe(false);
  });
});

describe("checkSubmissionSpam", () => {
  it("strips _t and applies the strict timing rule", async () => {
    const { env } = setup();
    const fields: Record<string, string> = { name: "Ada", message: "Hello", _t: "800" };
    expect(await checkSubmissionSpam(env, fields, "strict")).toBe("too_fast");
    expect("_t" in fields).toBe(false);
  });
  it("only strips _t when the filter is off", async () => {
    const { env } = setup();
    const fields: Record<string, string> = { email: "x@mailinator.com", m: "casino", _t: "1" };
    expect(await checkSubmissionSpam(env, fields, null)).toBeNull();
    expect(fields).toEqual({ email: "x@mailinator.com", m: "casino" });
  });
  it("flags a blocked submitter email domain at the basic level", async () => {
    const { env } = setup();
    expect(await checkSubmissionSpam(env, { Email: "bot@sub.mailinator.com", message: "hi" }, "basic")).toBe("blocked_domain:mailinator.com");
    expect(await checkSubmissionSpam(env, { email: "ada@example.com", message: "hi" }, "basic")).toBeNull();
  });
  it("does not look the list up when there is no email field", async () => {
    const { env, puts } = setup();
    expect(await checkSubmissionSpam(env, { message: "hi" }, "basic")).toBeNull();
    expect(puts).toHaveLength(0);
  });
});

describe("honeypotTripped", () => {
  it("is not tripped by an empty or missing field", () => {
    expect(honeypotTripped(undefined)).toBe(false);
    expect(honeypotTripped("")).toBe(false);
    expect(honeypotTripped("   ")).toBe(false);
  });
  it("is not tripped by an unchecked checkbox sent as JSON false (React Hook Form, v-model)", () => {
    expect(honeypotTripped("false")).toBe(false);
    expect(honeypotTripped("FALSE")).toBe(false);
    expect(honeypotTripped("0")).toBe(false);
    expect(honeypotTripped("off")).toBe(false);
  });
  it("is tripped by anything a bot fills in", () => {
    expect(honeypotTripped("on")).toBe(true);
    expect(honeypotTripped("true")).toBe(true);
    expect(honeypotTripped("1")).toBe(true);
    expect(honeypotTripped("http://spam.example")).toBe(true);
  });
});
