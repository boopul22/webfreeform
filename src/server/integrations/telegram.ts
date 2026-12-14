import { featureLimits } from "../app/features";
import { hmacHex } from "../crypto";
import type { Env } from "../env";
import { newId, sha256Hex } from "../ids";
import { isIntegrationAvailable } from "./availability";
import { sanitiseText, sendRequest } from "./outbound";
import { randomToken, sealConfig, type DeliveryPayload, type SendOutcome, type TelegramConfig } from "./store";

/**
 * Telegram bot integration (D8 as amended in docs/plan/11-feature-parity.md, T25).
 *
 * We only ever call https://api.telegram.org/bot<OUR_TOKEN>/<method>; the token never reaches a tenant, a log line
 * or the delivery log. A chat is linked in one of two ways:
 *   1. Deep link t.me/<bot>?start=<code> (or ?startgroup=<code>): the bot receives "/start <code>" from the chat
 *      on POST /hooks/telegram and links that chat to the form.
 *   2. A typed chat id or @channel: the bot posts a 6-digit code there (it must already be a member), and the owner
 *      types it back in the dashboard.
 * Messages use parse_mode HTML with every value escaped and wrapped in <code> (no mentions, no links parsed),
 * link previews off, at most 4,096 characters.
 */

export const START_CODE_TTL_MS = 15 * 60_000;
export const VERIFY_CODE_TTL_MS = 15 * 60_000;
export const VERIFY_MAX_TRIES = 5;
const MESSAGE_MAX = 4096;
const VALUE_MAX = 1000;

export const htmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const code = (s: string) => `<code>${htmlEscape(s)}</code>`;
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function telegramText(p: DeliveryPayload): string {
  let out = `<b>${p.test ? "Test submission" : "New submission"}</b>\nForm: ${code(cut(p.formName, 200))}\n`;
  const entries = Object.entries(p.fields);
  let shown = 0;
  for (const [name, value] of entries) {
    const line = `\n${code(cut(name, 100))}\n${code(cut(value || "(empty)", VALUE_MAX))}\n`;
    if (out.length + line.length > MESSAGE_MAX - 200) break;
    out += line;
    shown++;
  }
  if (shown < entries.length) out += `\n${entries.length - shown} more fields in the dashboard.\n`;
  for (const a of p.attachments.slice(0, 5)) {
    const line = `\nFile: ${code(cut(a.filename, 120))}\n${code(a.downloadUrl)}\n`;
    if (out.length + line.length > MESSAGE_MAX - 80) break;
    out += line;
  }
  out += `\n${code(p.submissionId)}`;
  return out.length > MESSAGE_MAX ? out.slice(0, MESSAGE_MAX) : out;
}

export function telegramMessageBody(chatId: string, p: DeliveryPayload): Record<string, unknown> {
  return { chat_id: chatId, text: telegramText(p), parse_mode: "HTML", link_preview_options: { is_disabled: true } };
}

interface TgResponse<T = unknown> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number; migrate_to_chat_id?: number };
}

/** Call a Bot API method. The token is only in the URL we build here; errors never echo the URL. */
export async function telegramCall<T = unknown>(
  env: Env,
  method: string,
  body: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<{ status: number | null; durationMs: number; data: TgResponse<T> | null; error: string | null; retryAfter: number | null }> {
  const token = env.TELEGRAM_BOT_TOKEN ?? "";
  const r = await sendRequest(
    `https://api.telegram.org/bot${token}/${method}`,
    { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } },
    fetcher,
  );
  let data: TgResponse<T> | null = null;
  try {
    data = JSON.parse(r.body) as TgResponse<T>;
  } catch {
    /* not JSON */
  }
  const error = r.ok && data?.ok ? null : sanitiseText(data?.description ? `Telegram: ${data.description}` : (r.error ?? "Telegram did not answer."));
  // Never let a token-bearing string through (defensive: Telegram does not echo it).
  const safe = error && token ? error.split(token).join("[token]") : error;
  return { status: r.status, durationMs: r.durationMs, data, error: safe, retryAfter: data?.parameters?.retry_after ?? r.retryAfter };
}

export async function sendTelegram(
  env: Env,
  cfg: TelegramConfig,
  p: DeliveryPayload,
  fetcher: typeof fetch = fetch,
): Promise<SendOutcome & { migrateTo?: string }> {
  let r = await telegramCall(env, "sendMessage", telegramMessageBody(cfg.chatId, p), fetcher);
  let migrateTo: string | undefined;
  // A group that became a supergroup has a new id: follow it once and let the caller store it.
  const newId = r.data?.parameters?.migrate_to_chat_id;
  if (!r.data?.ok && newId) {
    migrateTo = String(newId);
    r = await telegramCall(env, "sendMessage", telegramMessageBody(migrateTo, p), fetcher);
  }
  if (r.data?.ok) return { ok: true, status: r.status, error: null, durationMs: r.durationMs, migrateTo };
  const desc = (r.data?.description ?? "").toLowerCase();
  if (r.status === 403 || desc.includes("chat not found") || desc.includes("bot was kicked") || desc.includes("not a member")) {
    return { ok: false, status: r.status, error: r.error, durationMs: r.durationMs, permanent: true, disable: "The bot can no longer post to this chat.", migrateTo };
  }
  if (r.status === 401) {
    // Our token is wrong: an instance problem, not the tenant's. Retry later without disabling.
    return { ok: false, status: r.status, error: "Telegram refused the bot token.", durationMs: r.durationMs, retryAfter: 3600, migrateTo };
  }
  return { ok: false, status: r.status, error: r.error, durationMs: r.durationMs, retryAfter: r.retryAfter, migrateTo };
}

/** Lookup key for a chat id in config_public (so my_chat_member updates can find links without decrypting). */
export const chatRef = (env: Env, chatId: string) => hmacHex(env, `telegram-chat:${chatId}`);

interface TgChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
  title?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
}

export function chatLabel(chat: TgChat): string {
  if (chat.title) return cut(chat.title, 80);
  if (chat.username) return `@${chat.username}`;
  return cut([chat.first_name, chat.last_name].filter(Boolean).join(" ") || "Private chat", 80);
}

// ------------------------------------------------------------------------------------------------ deep-link linking

export async function createStartCode(env: Env, o: { ownerId: string; userId: string; formId: string }, now = Date.now()) {
  const value = randomToken(24); // 32 characters of [A-Za-z0-9_-]: valid for t.me start parameters
  const expiresAt = now + START_CODE_TTL_MS;
  await env.DB.prepare(
    `INSERT INTO link_codes (id, purpose, owner_id, user_id, form_id, data, expires_at, created_at) VALUES (?1, 'telegram_start', ?2, ?3, ?4, NULL, ?5, ?6)`,
  )
    .bind(await sha256Hex(value), o.ownerId, o.userId, o.formId, expiresAt, now)
    .run();
  const bot = (env.TELEGRAM_BOT_USERNAME ?? "").replace(/^@/, "");
  return { deepLink: `https://t.me/${bot}?start=${value}`, expiresAt };
}

const START_RE = /^\/start(?:@[A-Za-z0-9_]{3,64})?\s+([A-Za-z0-9_-]{16,64})\s*$/;

interface TgUpdate {
  message?: { chat?: TgChat; text?: string };
  channel_post?: { chat?: TgChat; text?: string };
  my_chat_member?: { chat?: TgChat; new_chat_member?: { status?: string } };
}

/** Count the form's integrations against the plan cap; returns the form's owner plan row or null. */
async function formForLink(env: Env, formId: string, ownerId: string) {
  return env.DB.prepare(
    `SELECT f.id, f.name, COALESCE(u.plan, 'free') AS plan, (SELECT COUNT(*) FROM integrations i WHERE i.form_id = f.id) AS n
       FROM forms f JOIN users u ON u.id = f.owner_id WHERE f.id = ?1 AND f.owner_id = ?2 AND f.deleted_at IS NULL`,
  )
    .bind(formId, ownerId)
    .first<{ id: string; name: string; plan: string; n: number }>();
}

/**
 * Handle one update from Telegram (already authenticated by the secret header). Never throws for bad input:
 * Telegram retries non-2xx answers, so the route always answers 200.
 */
export async function handleTelegramUpdate(env: Env, update: TgUpdate, fetcher: typeof fetch = fetch, now = Date.now()): Promise<string> {
  if (update.my_chat_member?.chat) {
    const status = update.my_chat_member.new_chat_member?.status;
    if (status === "left" || status === "kicked") {
      const ref = await chatRef(env, String(update.my_chat_member.chat.id));
      await env.DB.prepare(
        `UPDATE integrations SET enabled = 0, disabled_reason = 'The bot was removed from the chat.', updated_at = ?2
          WHERE type = 'telegram' AND json_extract(config_public, '$._chatRef') = ?1 AND enabled = 1`,
      )
        .bind(ref, now)
        .run();
      return "removed";
    }
    return "ignored";
  }
  const msg = update.message ?? update.channel_post;
  const chat = msg?.chat;
  const m = msg?.text ? START_RE.exec(msg.text.trim()) : null;
  if (!chat || !m) return "ignored";

  const claimed = await env.DB.prepare(
    `UPDATE link_codes SET used_at = ?2 WHERE id = ?1 AND purpose = 'telegram_start' AND used_at IS NULL AND expires_at > ?2
     RETURNING owner_id, user_id, form_id`,
  )
    .bind(await sha256Hex(m[1]!), now)
    .first<{ owner_id: string; user_id: string; form_id: string | null }>();
  if (!claimed?.form_id) {
    await telegramCall(env, "sendMessage", { chat_id: chat.id, text: "This link has expired. Open the form's Integrations tab and try again." }, fetcher);
    return "expired";
  }
  const form = await formForLink(env, claimed.form_id, claimed.owner_id);
  const limits = featureLimits(form?.plan);
  if (!form || !isIntegrationAvailable(env, "telegram") || !limits.integrations.enabled || form.n >= limits.integrations.maxPerForm) {
    await telegramCall(env, "sendMessage", { chat_id: chat.id, text: "This chat could not be connected. Check the form's Integrations tab." }, fetcher);
    return "refused";
  }
  const chatId = String(chat.id);
  const display = { chat: chatLabel(chat), chatType: chat.type, _chatRef: await chatRef(env, chatId) };
  await env.DB.prepare(
    `INSERT INTO integrations (id, form_id, type, name, enabled, config_enc, config_public, created_at, updated_at)
     VALUES (?1, ?2, 'telegram', NULL, 1, ?3, ?4, ?5, ?5)`,
  )
    .bind(newId("int", now), form.id, await sealConfig(env, { chatId }), JSON.stringify(display), now)
    .run();
  await telegramCall(
    env,
    "sendMessage",
    {
      chat_id: chat.id,
      text: `Connected. New submissions from ${code(cut(form.name, 200))} will appear here.`,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    },
    fetcher,
  );
  return "linked";
}

// ------------------------------------------------------------------------------------------------ typed chat + code

export function sixDigitCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000;
  return String(n).padStart(6, "0");
}

export const verifyCodeId = (integrationId: string, value: string) => sha256Hex(`telegram-verify:${integrationId}:${value}`);

/** Resolve a typed chat id or @channel through getChat. The bot must already be in that chat. */
export async function resolveChat(env: Env, chat: string, fetcher: typeof fetch = fetch): Promise<TgChat | null> {
  const r = await telegramCall<TgChat>(env, "getChat", { chat_id: chat }, fetcher);
  return r.data?.ok && r.data.result ? r.data.result : null;
}

export async function sendVerifyCode(env: Env, chatId: string, value: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const r = await telegramCall(
    env,
    "sendMessage",
    {
      chat_id: chatId,
      text: `Your WebfreeForm code is ${code(value)}. Enter it in the dashboard to connect this chat. If you did not ask for it, you can ignore this message.`,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    },
    fetcher,
  );
  return r.data?.ok === true;
}
