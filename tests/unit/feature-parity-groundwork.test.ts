import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { featureLimits, FREE_LIMITS, PLAN_FEATURE_LIMITS } from "../../src/server/app/features";
import { getFormDetail, updateFormSettings } from "../../src/server/app/forms";
import {
  autoresponderTextProblem,
  DISCORD_WEBHOOK_RE,
  fillFieldTokens,
  outboundUrlProblem,
  safeFilename,
  SLACK_WEBHOOK_RE,
  TELEGRAM_CHAT_RE,
} from "../../src/server/app/validation";
import { splitSql } from "../../src/server/devMigrate";
import type { Env } from "../../src/server/env";
import { availability } from "../../src/server/integrations/availability";
import { expiresAtForForm } from "../../src/server/retention";
import { createD1, createKv, DAY, seedOwner } from "./helpers/d1";

function setup(extra: Partial<Env> = {}) {
  const { db, d1 } = createD1();
  const { kv } = createKv();
  const env = { DB: d1, CACHE: kv, ENVIRONMENT: "test", SECRET_KEY: "test-secret", APP_NAME: "WebfreeForm", ...extra } as unknown as Env;
  return { db, env };
}

function addRecipient(db: ReturnType<typeof setup>["db"], user: string, form: string, id: string) {
  db.prepare(`INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES (?, ?, ?, 1, 0)`).run(id, user, `${id}@example.test`);
  db.prepare(`INSERT INTO form_recipients (form_id, address_id, created_at) VALUES (?, ?, 0)`).run(form, id);
}

describe("migration 0010_feature_parity", () => {
  it("splits into statements the dev migrator can run", () => {
    const sql = readFileSync(join(import.meta.dirname, "../../migrations/0010_feature_parity.sql"), "utf8");
    const stmts = splitSql(sql);
    expect(stmts.length).toBeGreaterThan(20);
    expect(stmts.at(-2)).toMatch(/^UPDATE plans SET max_upload_bytes = 10485760 WHERE/);
  });
  it("keeps existing rows working with safe defaults", () => {
    const { db } = setup();
    const { form } = seedOwner(db);
    const row = db.prepare(`SELECT spam_level, show_visitor_ip, uploads_enabled, keep_forever, autoresponder_enabled FROM forms WHERE id = ?`).get(form);
    expect(row).toEqual({ spam_level: "basic", show_visitor_ip: 0, uploads_enabled: 0, keep_forever: 0, autoresponder_enabled: 0 });
    const plans = db.prepare(`SELECT id, max_upload_bytes FROM plans ORDER BY id`).all();
    expect(plans.every((p) => (p as { max_upload_bytes: number }).max_upload_bytes === 10_485_760)).toBe(true);
  });
  it("keep_forever keeps clean rows but not spam", () => {
    const { db } = setup();
    const { form } = seedOwner(db);
    db.prepare(`UPDATE forms SET keep_forever = 1 WHERE id = ?`).run(form);
    const e = (spam: number) => (db.prepare(`SELECT ${expiresAtForForm("?1", "?2", "?3")} AS e`).get(form, 1000, spam) as { e: number | null }).e;
    expect(e(0)).toBeNull();
    expect(e(1)).toBe(1000 + 7 * DAY);
  });
});

describe("feature limits", () => {
  it("Free has every feature; unknown plans get Free; paid plans only raise limits", () => {
    expect(featureLimits("free")).toBe(FREE_LIMITS);
    expect(featureLimits("custom-self-host-plan")).toBe(FREE_LIMITS);
    expect(featureLimits(null)).toBe(FREE_LIMITS);
    expect(FREE_LIMITS.uploads).toMatchObject({ enabled: true, maxFilesPerSubmission: 5, maxBytesPerSubmission: 10 * 1024 * 1024 });
    expect([FREE_LIMITS.integrations.enabled, FREE_LIMITS.api.enabled, FREE_LIMITS.autoresponder.enabled, FREE_LIMITS.team.enabled]).toEqual([true, true, true, true]);
    expect(FREE_LIMITS.integrations.types).toEqual(["webhook", "slack", "discord", "telegram", "google_sheets"]);
    expect([FREE_LIMITS.spam.strict, FREE_LIMITS.spamRules.aiCheck]).toEqual([true, true]);
    for (const p of ["pro", "agency"]) {
      expect(PLAN_FEATURE_LIMITS[p]!.uploads.monthlyBytes).toBeGreaterThan(FREE_LIMITS.uploads.monthlyBytes);
      expect(PLAN_FEATURE_LIMITS[p]!.spamRules.aiChecksPerDay).toBeGreaterThan(FREE_LIMITS.spamRules.aiChecksPerDay);
    }
  });
});

describe("availability", () => {
  it("keeps Telegram and Sheets unavailable until every value is set", () => {
    const { env } = setup();
    expect(availability(env).integrations).toMatchObject({ webhook: true, telegram: false, google_sheets: false });
    expect(availability(env).uploads).toBe(false);
    const on = setup({
      TELEGRAM_BOT_TOKEN: "t",
      TELEGRAM_BOT_USERNAME: "bot",
      TELEGRAM_WEBHOOK_SECRET: "s",
      GOOGLE_SHEETS_ENABLED: "true",
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "secret",
      GOOGLE_PICKER_API_KEY: "key",
      GOOGLE_PROJECT_NUMBER: "123",
    } as Partial<Env>).env;
    expect(availability(on).integrations).toMatchObject({ telegram: true, google_sheets: true });
    expect(availability({ ...on, GOOGLE_SHEETS_ENABLED: "false" } as Env).integrations.google_sheets).toBe(false);
  });
});

describe("validators", () => {
  it("rejects SSRF-prone webhook URLs (R-OUT-1)", () => {
    const bad = [
      "http://hooks.example.com/x",
      "https://127.0.0.1/x",
      "https://2130706433/",
      "https://0x7f.1/",
      "https://[::1]/",
      "https://localhost/",
      "https://printer.local/",
      "https://svc.internal/",
      "https://user:pw@hooks.example.com/",
      "https://hooks.example.com:8443/",
      "https://intranet/",
      "https://api.webfreeform.com/submit",
    ];
    for (const u of bad) expect(outboundUrlProblem(u, ["webfreeform.com"]), u).not.toBeNull();
    expect(outboundUrlProblem("https://hooks.zapier.com/hooks/catch/1/abc", ["webfreeform.com"])).toBeNull();
  });
  it("pins Slack, Discord and Telegram formats (T14, D8)", () => {
    expect(SLACK_WEBHOOK_RE.test("https://hooks.slack.com/services/T0000000/B0000000/abcdefghijklmnopqrstuvwx")).toBe(true);
    expect(SLACK_WEBHOOK_RE.test("https://evil.com/services/T0000000/B0000000/abcdefghijklmnopqrstuvwx")).toBe(false);
    expect(DISCORD_WEBHOOK_RE.test("https://discord.com/api/webhooks/123456789012345678/" + "a".repeat(68))).toBe(true);
    expect(TELEGRAM_CHAT_RE.test("-1001234567890")).toBe(true);
    expect(TELEGRAM_CHAT_RE.test("@my_channel")).toBe(true);
    expect(TELEGRAM_CHAT_RE.test("https://t.me/x")).toBe(false);
  });
  it("keeps links and HTML out of autoresponder text (T03)", () => {
    expect(autoresponderTextProblem("Thanks, we will reply within a day.")).toBeNull();
    for (const t of ["Visit https://x.co", "see www.example.com", "go to evil.com/login", "<b>hi</b>", "javascript:alert(1)"]) {
      expect(autoresponderTextProblem(t), t).not.toBeNull();
    }
  });
  it("fills {field:x} tokens and sanitises filenames (T32)", () => {
    expect(fillFieldTokens("Hi {field:name}, re {field:topic}{field:missing}", { name: "Ann", topic: "Quote" })).toBe("Hi Ann, re Quote");
    expect(safeFilename("../../etc/passwd")).toBe("passwd");
    expect(safeFilename("report\u202Efdp.exe")).toBe("reportfdp.exe");
    expect(safeFilename("...")).toBe("file");
  });
});

describe("form settings (new keys)", () => {
  it("saves notification settings and Cc/Bcc roles", async () => {
    const { db, env } = setup();
    const { user, form } = seedOwner(db);
    addRecipient(db, user, form, "adr_a");
    addRecipient(db, user, form, "adr_b");
    const detail = await updateFormSettings(env, { id: user, plan: "free" }, form, {
      introText: "New lead from {field:name}",
      emailTemplate: "minimal",
      emailGrouping: true,
      showVisitorIp: true,
      spamLevel: "strict",
      ccIds: ["adr_b"],
    });
    expect(detail.settings).toMatchObject({ introText: "New lead from {field:name}", emailTemplate: "minimal", emailGrouping: true, showVisitorIp: true, spamLevel: "strict" });
    expect(detail.recipients.find((r) => r.id === "adr_b")?.delivery).toBe("cc");
    await expect(updateFormSettings(env, { id: user, plan: "free" }, form, { ccIds: ["adr_a", "adr_b"] })).rejects.toThrow(/at least one recipient in To/);
  });
  it("guards the autoresponder: subject, captcha, no links", async () => {
    const { db, env } = setup();
    const { user, form } = seedOwner(db);
    const owner = { id: user, plan: "free" };
    await expect(updateFormSettings(env, owner, form, { autoresponder: { enabled: true, subject: "Thanks" } })).rejects.toThrow(/captcha/);
    await expect(updateFormSettings(env, owner, form, { autoresponder: { intro: "see https://x.co" } })).rejects.toThrow(/Links/);
    await expect(updateFormSettings(env, owner, form, { autoresponder: { dailyCap: 100_000 } })).rejects.toThrow(/up to/);
    const d = await getFormDetail(env, user, form);
    expect(d.settings.autoresponder.enabled).toBe(false);
  });
  it("refuses uploads when R2 is missing and keep-forever on early access", async () => {
    const { db, env } = setup();
    const { user, form } = seedOwner(db);
    await expect(updateFormSettings(env, { id: user, plan: "free" }, form, { uploadsEnabled: true })).rejects.toThrow(/not available/);
    await expect(updateFormSettings(env, { id: user, plan: "free" }, form, { keepForever: true })).rejects.toThrow(/not part of your plan/);
  });
});
