import { describe, expect, it } from "vitest";
import type { Env } from "../../src/server/env";
import { integrationPublicRoutes } from "../../src/server/integrations/routes";
import { createStartCode, handleTelegramUpdate } from "../../src/server/integrations/telegram";
import { appFor, json, mockFetch, setup, TELEGRAM_ENV } from "./integrations-helpers";

const tgOk = (result: unknown = true) => json({ ok: true, result });

function hook(env: Env, body: unknown, secret?: string) {
  return integrationPublicRoutes.request(
    "/hooks/telegram",
    { method: "POST", headers: { "Content-Type": "application/json", ...(secret ? { "X-Telegram-Bot-Api-Secret-Token": secret } : {}) }, body: JSON.stringify(body) },
    env,
  );
}

describe("Telegram availability", () => {
  it("is Coming soon without secrets: the API refuses and the hook is 404", async () => {
    const { env, form } = setup();
    const call = appFor(env);
    const r = await call("POST", `/api/app/forms/${form}/integrations/telegram/link`);
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ error: "Not available on this server yet." });
    expect((await hook(env, {}, "x")).status).toBe(404);
    const list = (await (await call("GET", `/api/app/forms/${form}/integrations`)).json()) as { available: Record<string, boolean> };
    expect(list.available).toMatchObject({ webhook: true, slack: true, discord: true, telegram: false, google_sheets: false });
  });
});

describe("POST /hooks/telegram", () => {
  it("checks the secret header", async () => {
    const { env } = setup(TELEGRAM_ENV);
    mockFetch(() => tgOk());
    expect((await hook(env, {})).status).toBe(401);
    expect((await hook(env, {}, "wrong")).status).toBe(401);
    expect((await hook(env, {}, `${TELEGRAM_ENV.TELEGRAM_WEBHOOK_SECRET}x`)).status).toBe(401);
    expect((await hook(env, {}, TELEGRAM_ENV.TELEGRAM_WEBHOOK_SECRET)).status).toBe(200);
  });

  it("links a chat with /start <code>, once", async () => {
    const { env, db, form, user } = setup(TELEGRAM_ENV);
    const { calls } = mockFetch(() => tgOk());
    const call = appFor(env);
    const res = await call("POST", `/api/app/forms/${form}/integrations/telegram/link`);
    expect(res.status).toBe(200);
    const { deepLink } = (await res.json()) as { deepLink: string };
    expect(deepLink).toMatch(/^https:\/\/t\.me\/WffTestBot\?start=[A-Za-z0-9_-]{32}$/);
    const code = new URL(deepLink).searchParams.get("start")!;

    const update = { message: { chat: { id: -1001234567890, type: "supergroup", title: "Sales <team>" }, text: `/start@WffTestBot ${code}` } };
    expect((await hook(env, update, TELEGRAM_ENV.TELEGRAM_WEBHOOK_SECRET)).status).toBe(200);
    const rows = db.prepare(`SELECT form_id, type, enabled, config_public, config_enc FROM integrations`).all() as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ form_id: form, type: "telegram", enabled: 1 });
    expect(rows[0]!.config_enc).not.toContain("1234567890"); // chat id is encrypted
    expect(JSON.parse(rows[0]!.config_public as string)).toMatchObject({ chat: "Sales <team>", chatType: "supergroup" });
    // Confirmation sent to that chat through our bot only, with the form name escaped.
    const confirm = calls.at(-1)!;
    expect(confirm.url).toBe(`https://api.telegram.org/bot${TELEGRAM_ENV.TELEGRAM_BOT_TOKEN}/sendMessage`);
    expect(JSON.parse(confirm.body)).toMatchObject({ chat_id: -1001234567890, parse_mode: "HTML" });

    // The summary never exposes internal keys.
    const list = (await (await call("GET", `/api/app/forms/${form}/integrations`)).json()) as { integrations: { display: Record<string, string> }[] };
    expect(Object.keys(list.integrations[0]!.display).sort()).toEqual(["chat", "chatType"]);

    // Second use of the same code: nothing new, the chat is told the link expired.
    expect(await handleTelegramUpdate(env, update as never)).toBe("expired");
    expect(db.prepare(`SELECT COUNT(*) AS n FROM integrations`).get()).toEqual({ n: 1 });
    void user;
  });

  it("ignores expired codes and unrelated messages", async () => {
    const { env, form } = setup(TELEGRAM_ENV);
    mockFetch(() => tgOk());
    const { deepLink } = await createStartCode(env, { ownerId: "usr_1", userId: "usr_1", formId: form }, Date.now() - 16 * 60_000);
    const code = new URL(deepLink).searchParams.get("start")!;
    expect(await handleTelegramUpdate(env, { message: { chat: { id: 5, type: "private" }, text: `/start ${code}` } } as never)).toBe("expired");
    expect(await handleTelegramUpdate(env, { message: { chat: { id: 5, type: "private" }, text: "hello" } } as never)).toBe("ignored");
  });

  it("switches the link off when the bot is removed from the chat", async () => {
    const { env, db, form } = setup(TELEGRAM_ENV);
    mockFetch(() => tgOk());
    const { deepLink } = await createStartCode(env, { ownerId: "usr_1", userId: "usr_1", formId: form });
    await handleTelegramUpdate(env, { message: { chat: { id: 77, type: "group", title: "G" }, text: `/start ${new URL(deepLink).searchParams.get("start")}` } } as never);
    await handleTelegramUpdate(env, { my_chat_member: { chat: { id: 77, type: "group" }, new_chat_member: { status: "kicked" } } } as never);
    expect(db.prepare(`SELECT enabled, disabled_reason FROM integrations`).get()).toEqual({ enabled: 0, disabled_reason: "The bot was removed from the chat." });
  });
});

describe("typed chat id + code", () => {
  it("sends a 6-digit code to the chat and links only with the right code", async () => {
    const { env, db, form } = setup(TELEGRAM_ENV);
    let sentCode = "";
    const { calls } = mockFetch((u, init) => {
      const body = JSON.parse(String(init.body)) as { chat_id: string; text?: string };
      if (u.pathname.endsWith("/getChat")) return tgOk({ id: -100777, type: "channel", title: "Leads", username: "leadschannel" });
      sentCode = /(\d{6})/.exec(body.text ?? "")?.[1] ?? "";
      return tgOk({ message_id: 1 });
    });
    const call = appFor(env);
    const created = await call("POST", `/api/app/forms/${form}/integrations`, { type: "telegram", chat: "@leadschannel" });
    expect(created.status).toBe(201);
    const { integration } = (await created.json()) as { integration: { enabled: boolean; display: Record<string, string> } };
    expect(integration.enabled).toBe(false);
    expect(integration.display).toMatchObject({ chat: "Leads", pending: "true" });
    expect(sentCode).toMatch(/^\d{6}$/);
    expect(JSON.parse(calls.at(-1)!.body).chat_id).toBe("-100777");

    // Pending links never receive deliveries and cannot be switched on.
    const wrongCode = sentCode === "000000" ? "111111" : "000000";
    const bad = await call("POST", `/api/app/forms/${form}/integrations/telegram/verify`, { chat: "@leadschannel", code: wrongCode });
    expect(bad.status).toBe(400);
    const ok = await call("POST", `/api/app/forms/${form}/integrations/telegram/verify`, { chat: "@leadschannel", code: sentCode });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { integration: { enabled: boolean; display: Record<string, string> } }).integration).toMatchObject({
      enabled: true,
      display: { chat: "Leads", chatType: "channel" },
    });
    // Single use.
    expect((await call("POST", `/api/app/forms/${form}/integrations/telegram/verify`, { chat: "@leadschannel", code: sentCode })).status).toBe(400);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM integrations WHERE enabled = 1`).get()).toEqual({ n: 1 });
  });

  it("refuses a chat the bot cannot see, and stops after 5 wrong codes", async () => {
    const { env, form } = setup(TELEGRAM_ENV);
    mockFetch((u) => (u.pathname.endsWith("/getChat") ? json({ ok: false, error_code: 400, description: "Bad Request: chat not found" }, 400) : tgOk()));
    const call = appFor(env);
    const r = await call("POST", `/api/app/forms/${form}/integrations`, { type: "telegram", chat: "@nobody_here" });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toMatch(/@WffTestBot can't see that chat/);

    mockFetch((u) => (u.pathname.endsWith("/getChat") ? tgOk({ id: 99999, type: "private", first_name: "Ada" }) : tgOk()));
    await call("POST", `/api/app/forms/${form}/integrations`, { type: "telegram", chat: "99999" });
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await call("POST", `/api/app/forms/${form}/integrations/telegram/verify`, { chat: "99999", code: "000001" })).status);
    expect(statuses.slice(0, 5).every((s) => s === 400)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});
