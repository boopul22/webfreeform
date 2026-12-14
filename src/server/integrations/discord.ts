import { DISCORD_WEBHOOK_RE, normaliseDiscordUrl } from "../app/validation";
import { sendRequest } from "./outbound";
import type { DeliveryPayload, DiscordConfig, SendOutcome } from "./store";

/**
 * Discord webhook (T14, R-OUT-6). Only discord.com/api/webhooks/<id>/<token> (discordapp.com is normalised).
 * One embed; `allowed_mentions: {parse: []}` so @everyone, roles and users are never pinged, and Markdown
 * characters in values are escaped so masked links and formatting show as typed.
 */

const MAX_FIELDS = 24; // Discord allows 25; one is kept for the "more fields" note.
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Escape Discord Markdown: \ * _ ~ ` | > # - [ ] ( ) and mention/emoji angle brackets. */
export function discordEscape(s: string): string {
  return s.replace(/[\\*_~`|>#\-[\]()<:@]/g, (c) => `\\${c}`);
}

export function discordPayload(p: DeliveryPayload): Record<string, unknown> {
  const entries = Object.entries(p.fields);
  const fields = entries.slice(0, MAX_FIELDS).map(([name, value]) => ({
    name: cut(discordEscape(name), 256) || "\u200b",
    value: cut(discordEscape(value || "(empty)"), 1024),
    inline: false,
  }));
  if (entries.length > MAX_FIELDS) fields.push({ name: "More", value: `${entries.length - MAX_FIELDS} more fields in the dashboard.`, inline: false });
  let budget = 5000; // Discord caps an embed at 6,000 characters in total.
  const capped = fields.filter((f) => (budget -= f.name.length + f.value.length) >= 0);
  const files = p.attachments.slice(0, 5).map((a) => `${discordEscape(a.filename)}: <${a.downloadUrl}>`).join("\n");
  return {
    content: "",
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: cut(`${p.test ? "Test submission" : "New submission"}: ${discordEscape(p.formName)}`, 256),
        fields: capped,
        ...(files ? { description: cut(`Files:\n${files}`, 1000) } : {}),
        footer: { text: p.submissionId },
        timestamp: new Date(p.submittedAt).toISOString(),
      },
    ],
  };
}

export async function sendDiscord(cfg: DiscordConfig, p: DeliveryPayload, fetcher: typeof fetch = fetch): Promise<SendOutcome> {
  const url = normaliseDiscordUrl(cfg.url);
  if (!DISCORD_WEBHOOK_RE.test(url)) return { ok: false, status: null, error: "The Discord webhook URL is not valid.", durationMs: 0, permanent: true };
  const r = await sendRequest(url, { method: "POST", body: JSON.stringify(discordPayload(p)), headers: { "Content-Type": "application/json" } }, fetcher);
  let retryAfter = r.retryAfter;
  if (r.status === 429) {
    try {
      const v = Number((JSON.parse(r.body) as { retry_after?: number }).retry_after);
      if (Number.isFinite(v)) retryAfter = Math.ceil(v);
    } catch {
      /* keep the header value */
    }
  }
  // 404 Unknown Webhook / 401 Invalid Webhook Token: deleted in Discord.
  const permanent = r.status === 404 || r.status === 401;
  return { ok: r.ok, status: r.status, error: r.error, durationMs: r.durationMs, permanent, retryAfter, ...(permanent ? { disable: "Discord says this webhook no longer exists." } : {}) };
}

export function discordDisplay(url: string): Record<string, string> {
  const m = /webhooks\/(\d+)\//.exec(url);
  return m ? { host: "discord.com", webhook: m[1]! } : { host: "discord.com" };
}
