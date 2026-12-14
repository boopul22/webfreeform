import { SLACK_WEBHOOK_RE } from "../app/validation";
import { sendRequest } from "./outbound";
import type { DeliveryPayload, SendOutcome, SlackConfig } from "./store";

/**
 * Slack incoming webhook (T14, R-OUT-6). Only https://hooks.slack.com/services/... URLs are accepted. Every value
 * goes into `plain_text` objects, so mrkdwn, links and mentions (<!channel>, <@U1>) are shown as typed. The
 * top-level `text` (used for notifications) is fixed copy plus the form name, with Slack's & < > escaping.
 */

const MAX_FIELD_BLOCKS = 40;
const SECTION_MAX = 2900;

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
/** Slack control-sequence escaping for mrkdwn text. */
export const slackEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function slackPayload(p: DeliveryPayload): Record<string, unknown> {
  const title = `${p.test ? "Test submission" : "New submission"}: ${p.formName}`;
  const entries = Object.entries(p.fields);
  const blocks: Record<string, unknown>[] = [{ type: "header", text: { type: "plain_text", text: cut(title, 150), emoji: false } }];
  for (const [name, value] of entries.slice(0, MAX_FIELD_BLOCKS)) {
    blocks.push({ type: "section", text: { type: "plain_text", text: cut(`${name}: ${value || "(empty)"}`, SECTION_MAX), emoji: false } });
  }
  if (entries.length > MAX_FIELD_BLOCKS) {
    blocks.push({ type: "section", text: { type: "plain_text", text: `${entries.length - MAX_FIELD_BLOCKS} more fields in the dashboard.`, emoji: false } });
  }
  for (const a of p.attachments.slice(0, 5)) {
    blocks.push({ type: "section", text: { type: "plain_text", text: cut(`File: ${a.filename} (${a.downloadUrl})`, SECTION_MAX), emoji: false } });
  }
  blocks.push({
    type: "context",
    elements: [{ type: "plain_text", text: cut(`${p.submissionId} · ${new Date(p.submittedAt).toISOString()}`, 150), emoji: false }],
  });
  return { text: slackEscape(cut(title, 300)), blocks, unfurl_links: false, unfurl_media: false };
}

export async function sendSlack(cfg: SlackConfig, p: DeliveryPayload, fetcher: typeof fetch = fetch): Promise<SendOutcome> {
  if (!SLACK_WEBHOOK_RE.test(cfg.url)) return { ok: false, status: null, error: "The Slack webhook URL is not valid.", durationMs: 0, permanent: true };
  const r = await sendRequest(cfg.url, { method: "POST", body: JSON.stringify(slackPayload(p)), headers: { "Content-Type": "application/json" } }, fetcher);
  // Slack answers 404 no_service / 410 channel_is_archived / 403 action_prohibited when the webhook is gone.
  const permanent = r.status === 404 || r.status === 410 || r.status === 403;
  return { ok: r.ok, status: r.status, error: r.error, durationMs: r.durationMs, permanent, retryAfter: r.retryAfter, ...(permanent ? { disable: "Slack says this webhook no longer works." } : {}) };
}

/** Non-secret display data: the workspace and webhook ids from the URL path (the last part is the secret). */
export function slackDisplay(url: string): Record<string, string> {
  const m = /services\/([A-Z0-9]+)\/([A-Z0-9]+)\//.exec(url);
  return m ? { host: "hooks.slack.com", workspace: m[1]!, webhook: m[2]! } : { host: "hooks.slack.com" };
}
