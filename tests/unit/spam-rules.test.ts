import { describe, expect, it, vi } from "vitest";
import { FREE_LIMITS } from "../../src/server/app/features";
import { getFormDetail, updateFormSettings } from "../../src/server/app/forms";
import { formSettingsSchema } from "../../src/server/app/validation";
import { handleQueue } from "../../src/server/consumer";
import type { Env, Job, PendingSubmission, WorkersAi } from "../../src/server/env";
import {
  AI_SPAM_MODEL,
  aiSpamCheck,
  aiSubmissionText,
  DEFAULT_SPAM_RULES,
  duplicateFingerprint,
  matchSpamRules,
  mergeSpamRules,
  JEV_URL,
  parseAiVerdict,
  parseJevVerdict,
  parseSpamRules,
} from "../../src/server/spamRules";
import type { SpamRules } from "../../src/server/app/types";
import { createD1, createKv, seedOwner } from "./helpers/d1";

type DB = ReturnType<typeof createD1>["db"];

function setup(opts: { ai?: WorkersAi; plan?: string } = {}) {
  const { db, d1 } = createD1();
  const { kv, store } = createKv();
  const sent: Job[] = [];
  const env = {
    DB: d1,
    CACHE: kv,
    JOBS: { send: async (j: Job) => void sent.push(j), sendBatch: async (b: { body: Job }[]) => void sent.push(...b.map((x) => x.body)) },
    ENVIRONMENT: "development",
    EMAIL: { send: async () => ({ messageId: "m1" }) },
    SECRET_KEY: "test-secret-key",
    APP_NAME: "WebfreeForm",
    MAIL_FROM: "notifications@notify.example.test",
    ...(opts.ai ? { AI: opts.ai } : {}),
  } as unknown as Env;
  const { user, form } = seedOwner(db, { plan: opts.plan });
  db.prepare(`INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES ('adr_1', ?, 'team@example.test', 1, 1)`).run(user);
  db.prepare(`INSERT INTO form_recipients (form_id, address_id, created_at) VALUES (?, 'adr_1', 1)`).run(form);
  return { db, env, user, form, sent, store };
}

const rules = (r: Partial<SpamRules>): SpamRules => ({ ...DEFAULT_SPAM_RULES, ...r, duplicate: { ...DEFAULT_SPAM_RULES.duplicate, ...r.duplicate } });
const setRules = (db: DB, r: Partial<SpamRules>) => db.prepare(`UPDATE forms SET spam_rules = ?`).run(JSON.stringify(rules(r)));

let n = 0;
function pending(form: string, user: string, extra: Partial<PendingSubmission> = {}): PendingSubmission {
  return {
    id: `sub_${String(++n).padStart(5, "0")}`,
    formId: form,
    ownerId: user,
    createdAt: Date.now(),
    isSpam: false,
    spamReason: null,
    email: "visitor@example.test",
    senderName: null,
    subject: null,
    fromName: null,
    replyTo: null,
    siteUrl: null,
    ipHash: null,
    userAgent: null,
    country: "GB",
    fields: { name: "Ann", email: "visitor@example.test", message: "Hello, can I book a table?" },
    linkOrigin: null,
    ...extra,
  };
}

async function ingest(env: Env, s: PendingSubmission) {
  const msg = { body: { t: "ingest", submission: s } as Job, attempts: 1, ack() {}, retry: vi.fn() };
  await handleQueue({ messages: [msg] } as unknown as MessageBatch<Job>, env);
  expect(msg.retry).not.toHaveBeenCalled();
}
const stored = (db: DB, id: string) => db.prepare(`SELECT is_spam, spam_reason FROM submissions WHERE id = ?`).get(id) as { is_spam: number; spam_reason: string | null };

const aiStub = (reply: unknown | (() => Promise<unknown>)) => {
  const run = vi.fn(async (_model: string, _inputs: Record<string, unknown>) => (typeof reply === "function" ? (reply as () => Promise<unknown>)() : reply));
  return { run } as WorkersAi & { run: typeof run };
};

// ------------------------------------------------------------------------------------------------ block lists

describe("block lists", () => {
  const base = { email: "ann@shop.example.test", replyTo: null, subject: null, country: "GB", fields: { message: "Our wholesale prices" } };

  it("blocked words match whole words in any case, in fields and the subject", () => {
    const r = rules({ words: ["sale", "guest post"] });
    expect(matchSpamRules(r, base)).toBeNull(); // "wholesale" is not "sale"
    expect(matchSpamRules(r, { ...base, fields: { m: "Big SALE today!" } })).toBe("rule:word:sale");
    expect(matchSpamRules(r, { ...base, subject: "A sale for you" })).toBe("rule:word:sale");
    expect(matchSpamRules(r, { ...base, fields: { m: "Offer: guest\n  post on your blog" } })).toBe("rule:word:guest post");
  });

  it("blocked emails are exact, across the email, reply-to and any email-only field", () => {
    const r = rules({ emails: ["bad@example.test"] });
    expect(matchSpamRules(r, base)).toBeNull();
    expect(matchSpamRules(r, { ...base, email: "Bad@Example.test" })).toBe("rule:email:bad@example.test");
    expect(matchSpamRules(r, { ...base, email: null, fields: { contact: " bad@example.test " } })).toBe("rule:email:bad@example.test");
    expect(matchSpamRules(r, { ...base, replyTo: "bad@example.test" })).toBe("rule:email:bad@example.test");
  });

  it("blocked domains include subdomains and .tld entries", () => {
    expect(matchSpamRules(rules({ domains: ["example.test"] }), base)).toBe("rule:domain:example.test");
    expect(matchSpamRules(rules({ domains: ["shop.example.test"] }), base)).toBe("rule:domain:shop.example.test");
    expect(matchSpamRules(rules({ domains: ["other.test"] }), base)).toBeNull();
    expect(matchSpamRules(rules({ domains: [".test"] }), base)).toBe("rule:domain:.test");
  });

  it("blocked countries", () => {
    const r = rules({ blockedCountries: ["RU", "T1"] });
    expect(matchSpamRules(r, base)).toBeNull();
    expect(matchSpamRules(r, { ...base, country: "ru" })).toBe("rule:country:RU");
    expect(matchSpamRules(r, { ...base, country: "T1" })).toBe("rule:country:T1");
  });

  it("allow-only countries; unknown countries are let through", () => {
    const r = rules({ allowedCountries: ["GB", "IE"] });
    expect(matchSpamRules(r, base)).toBeNull();
    expect(matchSpamRules(r, { ...base, country: "US" })).toBe("rule:country:US");
    expect(matchSpamRules(r, { ...base, country: null })).toBeNull();
    expect(matchSpamRules(r, { ...base, country: "XX" })).toBeNull();
  });

  it("the consumer stores a match in spam, never emailed or counted", async () => {
    const t = setup();
    setRules(t.db, { words: ["casino"] });
    const s = pending(t.form, t.user, { fields: { message: "Best Casino bonus" } });
    await ingest(t.env, s);
    expect(stored(t.db, s.id)).toEqual({ is_spam: 1, spam_reason: "rule:word:casino" });
    expect(t.sent.filter((j) => j.t === "notify")).toEqual([]);
    const usage = t.db.prepare(`SELECT submissions, spam_submissions FROM usage`).get() as { submissions: number; spam_submissions: number };
    expect(usage).toEqual({ submissions: 0, spam_submissions: 1 });

    const clean = pending(t.form, t.user);
    await ingest(t.env, clean);
    expect(stored(t.db, clean.id)).toEqual({ is_spam: 0, spam_reason: null });
    expect(t.sent.filter((j) => j.t === "notify")).toHaveLength(1);
  });

  it("keeps an earlier spam reason", async () => {
    const t = setup();
    setRules(t.db, { words: ["casino"] });
    const s = pending(t.form, t.user, { isSpam: true, spamReason: "keyword:casino", fields: { m: "casino" } });
    await ingest(t.env, s);
    expect(stored(t.db, s.id)).toEqual({ is_spam: 1, spam_reason: "keyword:casino" });
  });
});

// ------------------------------------------------------------------------------------------------ duplicates

describe("duplicate filter", () => {
  it("fingerprint ignores case, spacing and key order", () => {
    expect(duplicateFingerprint({ b: "Hello  World ", a: "x" })).toBe(duplicateFingerprint({ a: "X", b: "hello world" }));
    expect(duplicateFingerprint({ a: " " })).toBe("");
  });

  it("marks the same values within the window as spam, and not after it", async () => {
    const t = setup();
    setRules(t.db, { duplicate: { enabled: true, minutes: 5 } });
    const first = pending(t.form, t.user);
    await ingest(t.env, first);
    const second = pending(t.form, t.user, { fields: { ...first.fields, message: "hello,  CAN I book a table?" } });
    await ingest(t.env, second);
    expect(stored(t.db, first.id).is_spam).toBe(0);
    expect(stored(t.db, second.id)).toEqual({ is_spam: 1, spam_reason: "rule:duplicate" });

    // The key carries a TTL of the window and holds no values in clear.
    const keys = [...t.store.keys()].filter((k) => k.startsWith("dup:"));
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toContain("table");
    expect(t.store.get(keys[0]!)).toBe(first.id);

    // Past the window, KV has expired the key: the same values are clean again.
    t.store.delete(keys[0]!);
    const later = pending(t.form, t.user);
    await ingest(t.env, later);
    expect(stored(t.db, later.id).is_spam).toBe(0);
  });

  it("uses the window as the KV TTL", async () => {
    const { kv, puts } = createKv();
    const { isDuplicate } = await import("../../src/server/spamRules");
    const env = { CACHE: kv, SECRET_KEY: "k" } as unknown as Env;
    await isDuplicate(env, { id: "sub_a", formId: "frm_1", fields: { a: "b" } }, 30);
    expect(puts[0]?.opts).toEqual({ expirationTtl: 1800 });
    expect(await isDuplicate(env, { id: "sub_a", formId: "frm_1", fields: { a: "b" } }, 30)).toBe(false); // redelivery
    expect(await isDuplicate(env, { id: "sub_b", formId: "frm_1", fields: { a: "B" } }, 30)).toBe(true);
    expect(await isDuplicate(env, { id: "sub_c", formId: "frm_2", fields: { a: "b" } }, 30)).toBe(false); // other form
  });

  it("is off unless switched on", async () => {
    const t = setup();
    setRules(t.db, { words: ["zzz"] });
    const a = pending(t.form, t.user);
    const b = pending(t.form, t.user);
    await ingest(t.env, a);
    await ingest(t.env, b);
    expect(stored(t.db, b.id).is_spam).toBe(0);
  });
});

// ------------------------------------------------------------------------------------------------ AI check

describe("AI check", () => {
  it("marks spam with a short reason, sending only the typed text", async () => {
    const ai = aiStub({ response: '{"spam": true, "reason": "SEO: link offer"}' });
    const t = setup({ ai });
    setRules(t.db, { aiCheck: true });
    const s = pending(t.form, t.user, { fields: { message: "We sell backlinks" }, ipHash: "iphash123", userAgent: "UA" });
    await ingest(t.env, s);
    expect(stored(t.db, s.id)).toEqual({ is_spam: 1, spam_reason: "ai:SEO link offer" });
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(ai.run.mock.calls[0]![0]).toBe(AI_SPAM_MODEL);
    const prompt = JSON.stringify(ai.run.mock.calls[0]![1]);
    expect(prompt).toContain("We sell backlinks");
    expect(prompt).not.toContain("iphash123");
    expect(prompt).not.toContain("UA");
    expect(t.sent.filter((j) => j.t === "notify")).toEqual([]);
  });

  it("runs on a form whose owner never saved spam settings (spam_rules NULL = defaults, AI on)", async () => {
    const ai = aiStub({ response: '{"spam": true, "reason": "advertising"}' });
    const t = setup({ ai });
    expect(t.db.prepare(`SELECT spam_rules FROM forms`).get()).toEqual({ spam_rules: null });
    const s = pending(t.form, t.user, { fields: { message: "Buy proxies in bulk at https://example.test" } });
    await ingest(t.env, s);
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(stored(t.db, s.id)).toEqual({ is_spam: 1, spam_reason: "ai:advertising" });
  });

  it("lets clean submissions through", async () => {
    const ai = aiStub({ response: { spam: false, reason: "question" } });
    const t = setup({ ai });
    setRules(t.db, { aiCheck: true });
    const s = pending(t.form, t.user);
    await ingest(t.env, s);
    expect(stored(t.db, s.id).is_spam).toBe(0);
  });

  it("fails open on an error, an unreadable answer and a missing binding", async () => {
    const t = setup({ ai: aiStub(() => Promise.reject(new Error("boom"))) });
    setRules(t.db, { aiCheck: true });
    const s = pending(t.form, t.user);
    await ingest(t.env, s);
    expect(stored(t.db, s.id).is_spam).toBe(0);

    const t2 = setup({ ai: aiStub({ response: "I think it is spam" }) });
    setRules(t2.db, { aiCheck: true });
    const s2 = pending(t2.form, t2.user);
    await ingest(t2.env, s2);
    expect(stored(t2.db, s2.id).is_spam).toBe(0);

    const t3 = setup();
    setRules(t3.db, { aiCheck: true });
    const s3 = pending(t3.form, t3.user);
    await ingest(t3.env, s3);
    expect(stored(t3.db, s3.id).is_spam).toBe(0);
  });

  it("fails open on a timeout", async () => {
    const { kv } = createKv();
    const ai = aiStub(() => new Promise((r) => setTimeout(() => r({ response: '{"spam":true,"reason":"late"}' }), 200)));
    const s = pending("frm_1", "usr_1");
    const started = Date.now();
    expect(await aiSpamCheck({ AI: ai, CACHE: kv }, s, 10, { timeoutMs: 20 })).toBeNull();
    expect(Date.now() - started).toBeLessThan(150);
  });

  it("uses Jev on OpenRouter when a key is set: spam at P >= 0.85 with a reason, never Workers AI", async () => {
    const { kv } = createKv();
    const ai = aiStub(() => Promise.resolve({ response: '{"spam":false,"reason":"x"}' }));
    const calls: { url: string; init: RequestInit }[] = [];
    const reply = (p: number, choice = "seo_marketing") =>
      (async (url: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({ answers: { spam: { type: "noul", noul: p }, reason: { type: "choice", choice } } }), { status: 200 });
      }) as typeof fetch;
    const env = { AI: ai, CACHE: kv, OPENROUTER_API_KEY: "sk-or-test" };
    expect(await aiSpamCheck(env, pending("frm_1", "usr_1"), 10, { fetcher: reply(0.97) })).toBe("ai:SEO or marketing offer");
    expect(calls[0]!.url).toBe(JEV_URL);
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer sk-or-test");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.model).toBe("~typesafe/jev-latest");
    expect(body.questions.spam.type).toBe("noul");
    expect(body.provider).toEqual({ zdr: true, data_collection: "deny" });
    expect(body.state.submission).toContain("message");
    expect(await aiSpamCheck(env, pending("frm_1", "usr_1"), 10, { fetcher: reply(0.6) })).toBeNull();
    expect(ai.run).not.toHaveBeenCalled();
  });

  it("Jev fails open on an error status, a refusal and a timeout", async () => {
    const { kv } = createKv();
    const env = { CACHE: kv, OPENROUTER_API_KEY: "sk-or-test" };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const status = (async () => new Response("{}", { status: 402 })) as typeof fetch;
    expect(await aiSpamCheck(env, pending("frm_1", "usr_1"), 10, { fetcher: status })).toBeNull();
    expect(parseJevVerdict({ answers: { spam: { type: "refusal" } } })).toBeNull();
    const slow = ((_u: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const t = setTimeout(() => resolve(new Response("{}")), 300);
        init?.signal?.addEventListener("abort", () => (clearTimeout(t), reject(new Error("aborted"))));
      })) as typeof fetch;
    const started = Date.now();
    expect(await aiSpamCheck(env, pending("frm_1", "usr_1"), 10, { fetcher: slow, timeoutMs: 20 })).toBeNull();
    expect(Date.now() - started).toBeLessThan(200);
  });

  it("respects the daily cap per owner", async () => {
    const { kv, store } = createKv();
    const ai = aiStub({ response: '{"spam":true,"reason":"ad"}' });
    const now = Date.UTC(2026, 11, 13, 12);
    for (let i = 0; i < 3; i++) await aiSpamCheck({ AI: ai, CACHE: kv }, pending("frm_1", "usr_1"), 2, { now });
    expect(ai.run).toHaveBeenCalledTimes(2);
    expect(store.get("aiq:usr_1:2026-12-13")).toBe("2");
    // Another owner has their own count; the next day starts again.
    await aiSpamCheck({ AI: ai, CACHE: kv }, pending("frm_2", "usr_2"), 2, { now });
    await aiSpamCheck({ AI: ai, CACHE: kv }, pending("frm_1", "usr_1"), 2, { now: now + 86_400_000 });
    expect(ai.run).toHaveBeenCalledTimes(4);
  });

  it("never asks twice about one submission (queue redelivery)", async () => {
    const { kv } = createKv();
    const ai = aiStub({ response: '{"spam":true,"reason":"ad"}' });
    const s = pending("frm_1", "usr_1");
    expect(await aiSpamCheck({ AI: ai, CACHE: kv }, s, 10)).toBe("ai:ad");
    expect(await aiSpamCheck({ AI: ai, CACHE: kv }, s, 10)).toBe("ai:ad");
    expect(ai.run).toHaveBeenCalledTimes(1);
  });

  it("is skipped when off, and for spam already caught by a rule or the built-in filter", async () => {
    const ai = aiStub({ response: '{"spam":true,"reason":"ad"}' });
    const t = setup({ ai });
    setRules(t.db, { words: ["casino"], aiCheck: false });
    await ingest(t.env, pending(t.form, t.user)); // AI switched off by the owner
    expect(ai.run).not.toHaveBeenCalled();

    setRules(t.db, { words: ["casino"], aiCheck: true });
    const ruled = pending(t.form, t.user, { fields: { m: "casino" } });
    await ingest(t.env, ruled);
    const builtIn = pending(t.form, t.user, { isSpam: true, spamReason: "links:5" });
    await ingest(t.env, builtIn);
    expect(ai.run).not.toHaveBeenCalled();
    expect(stored(t.db, ruled.id).spam_reason).toBe("rule:word:casino");
  });

  it("text is cut to 2,000 characters; verdict parsing is strict", () => {
    expect(aiSubmissionText({ subject: "Hi", fields: { m: "x".repeat(5000) } })).toHaveLength(2000);
    expect(parseAiVerdict({ response: 'Sure! {"spam": false, "reason": "ok"}' })).toEqual({ spam: false, reason: "ok" });
    expect(parseAiVerdict({ response: '{"spam": "yes"}' })).toBeNull();
    expect(parseAiVerdict(null)).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ settings

describe("settings", () => {
  const owner = (user: string) => ({ id: user, plan: "free" });

  it("round-trips through PATCH and GET, normalised", async () => {
    const t = setup();
    const before = await getFormDetail(t.env, t.user, t.form);
    expect(before.settings.spamRules).toEqual(DEFAULT_SPAM_RULES);
    await updateFormSettings(t.env, owner(t.user), t.form, {
      spamRules: {
        words: ["  Casino ", "casino", "Guest   Post"],
        emails: ["Bad@Example.test"],
        domains: ["@Spam.test", "*.junk.test", ".xyz"],
        blockedCountries: ["ru", "T1"],
        allowedCountries: [],
        duplicate: { enabled: true, minutes: 30 },
        aiCheck: true,
      },
    });
    const d = await getFormDetail(t.env, t.user, t.form);
    expect(d.settings.spamRules).toEqual({
      words: ["casino", "guest post"],
      emails: ["bad@example.test"],
      domains: ["spam.test", "junk.test", ".xyz"],
      blockedCountries: ["RU", "T1"],
      allowedCountries: [],
      duplicate: { enabled: true, minutes: 30 },
      aiCheck: true,
    });
    // Partial patch keeps the rest.
    await updateFormSettings(t.env, owner(t.user), t.form, { spamRules: { aiCheck: false, duplicate: { minutes: 15 } } });
    const d2 = await getFormDetail(t.env, t.user, t.form);
    expect(d2.settings.spamRules).toMatchObject({ words: ["casino", "guest post"], aiCheck: false, duplicate: { enabled: true, minutes: 15 } });
    // "AI check off" on its own is stored, not NULL (NULL reads back as the default, which is on).
    await updateFormSettings(t.env, owner(t.user), t.form, {
      spamRules: { words: [], emails: [], domains: [], blockedCountries: [], duplicate: { enabled: false, minutes: 10 } },
    });
    expect((await getFormDetail(t.env, t.user, t.form)).settings.spamRules.aiCheck).toBe(false);
    // Back to the defaults stores NULL again.
    await updateFormSettings(t.env, owner(t.user), t.form, { spamRules: { aiCheck: true } });
    expect(t.db.prepare(`SELECT spam_rules FROM forms`).get()).toEqual({ spam_rules: null });
  });

  it("rejects bad entries with the field name", async () => {
    const t = setup();
    const o = owner(t.user);
    await expect(updateFormSettings(t.env, o, t.form, { spamRules: { emails: ["not-an-email"] } })).rejects.toMatchObject({ field: "spamRules.emails" });
    await expect(updateFormSettings(t.env, o, t.form, { spamRules: { domains: ["no spaces.com"] } })).rejects.toMatchObject({ field: "spamRules.domains" });
    await expect(updateFormSettings(t.env, o, t.form, { spamRules: { blockedCountries: ["GBR"] } })).rejects.toMatchObject({ field: "spamRules.blockedCountries" });
    await expect(updateFormSettings(t.env, o, t.form, { spamRules: { allowedCountries: ["XX"] } })).rejects.toMatchObject({ field: "spamRules.allowedCountries" });
    await expect(updateFormSettings(t.env, o, t.form, { spamRules: { words: ["a"] } })).rejects.toMatchObject({ field: "spamRules.words" });
    await expect(updateFormSettings(t.env, o, t.form, { spamRules: { duplicate: { minutes: 0 } } })).rejects.toMatchObject({ field: "spamRules.duplicate.minutes" });
    await expect(updateFormSettings(t.env, o, t.form, { spamRules: { duplicate: { minutes: 1441 } } })).rejects.toMatchObject({ field: "spamRules.duplicate.minutes" });
  });

  it("caps list size by plan", () => {
    const many = Array.from({ length: 201 }, (_, i) => `word${i}`);
    expect(() => mergeSpamRules(DEFAULT_SPAM_RULES, { words: many }, FREE_LIMITS.spamRules)).toThrow(/at most 200/);
    expect(mergeSpamRules(DEFAULT_SPAM_RULES, { words: many.slice(0, 200) }, FREE_LIMITS.spamRules).words).toHaveLength(200);
  });

  it("gates by plan", () => {
    const off = { ...FREE_LIMITS.spamRules, enabled: false, aiCheck: false };
    expect(() => mergeSpamRules(DEFAULT_SPAM_RULES, { words: ["x1"] }, off)).toThrow(/not part of your plan/);
    expect(() => mergeSpamRules(rules({ aiCheck: false }), { aiCheck: true }, { ...FREE_LIMITS.spamRules, aiCheck: false })).toThrow(/AI spam check/);
    // Clearing is always allowed.
    expect(mergeSpamRules(rules({ words: ["x1"] }), { words: [] }, off).words).toEqual([]);
  });

  it("zod schema enforces shape and hard caps at the edge", () => {
    expect(formSettingsSchema.safeParse({ spamRules: { words: ["ok"], duplicate: { enabled: true, minutes: 10 } } }).success).toBe(true);
    expect(formSettingsSchema.safeParse({ spamRules: { words: "casino" } }).success).toBe(false);
    expect(formSettingsSchema.safeParse({ spamRules: { words: ["x".repeat(255)] } }).success).toBe(false);
    expect(formSettingsSchema.safeParse({ spamRules: { words: Array(1001).fill("ab") } }).success).toBe(false);
    expect(formSettingsSchema.safeParse({ spamRules: { duplicate: { minutes: 2000 } } }).success).toBe(false);
    expect(formSettingsSchema.safeParse({ spamRules: { unknown: true } }).success).toBe(false);
  });

  it("parses stored JSON tolerantly and duplicates copy the rules", async () => {
    expect(parseSpamRules("not json")).toEqual(DEFAULT_SPAM_RULES);
    expect(parseSpamRules(JSON.stringify({ words: ["a", 3], duplicate: { enabled: true, minutes: 99999 } }))).toMatchObject({
      words: ["a"],
      duplicate: { enabled: true, minutes: 10 },
    });
    const t = setup();
    await updateFormSettings(t.env, owner(t.user), t.form, { spamRules: { words: ["casino"] } });
    const { duplicateForm } = await import("../../src/server/app/forms");
    const copy = await duplicateForm(t.env, owner(t.user), t.form);
    expect((await getFormDetail(t.env, t.user, copy.id)).settings.spamRules.words).toEqual(["casino"]);
  });

  it("AI check is on by default for every plan, with a daily cap", () => {
    expect(DEFAULT_SPAM_RULES.aiCheck).toBe(true);
    expect(parseSpamRules(null).aiCheck).toBe(true);
    expect(parseSpamRules(JSON.stringify({ aiCheck: false })).aiCheck).toBe(false);
    expect(FREE_LIMITS.spamRules).toEqual({ enabled: true, maxEntriesPerList: 200, aiCheck: true, aiChecksPerDay: 1000 });
  });
});
