import type { Env } from "../env";
import { checkOutboundUrl, sendRequest } from "./outbound";
import { randomToken, type DeliveryPayload, type SendOutcome, type WebhookConfig } from "./store";

/**
 * Generic webhook (T10, T12). JSON POST of {form_id, submission_id, submitted_at, fields, attachments}, signed with
 * HMAC-SHA256 over `t + "." + body` using a per-integration secret that the owner sees once.
 */

export const WEBHOOK_USER_AGENT = "WebfreeForm-Webhook/1";
export const SIGNATURE_HEADER = "X-WebfreeForm-Signature";
export const SECRET_PREFIX = "whsec_";

export function newSigningSecret(): string {
  return `${SECRET_PREFIX}${randomToken(32)}`;
}

export function webhookBody(p: DeliveryPayload): string {
  return JSON.stringify({
    form_id: p.formId,
    submission_id: p.submissionId,
    submitted_at: new Date(p.submittedAt).toISOString(),
    fields: p.fields,
    attachments: p.attachments.map((a) => ({
      id: a.id,
      filename: a.filename,
      field_name: a.fieldName,
      size: a.size,
      content_type: a.contentType,
      url: a.downloadUrl,
    })),
    ...(p.test ? { test: true } : {}),
  });
}

async function hmacHexWith(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, t + "." + body)>` */
export async function signatureHeader(secret: string, body: string, nowMs = Date.now()): Promise<string> {
  const t = Math.floor(nowMs / 1000);
  return `t=${t},v1=${await hmacHexWith(secret, `${t}.${body}`)}`;
}

/** Receiver-side check, used by tests and shown in the docs: 5-minute tolerance. */
export async function verifySignature(secret: string, body: string, header: string, nowMs = Date.now(), toleranceS = 300): Promise<boolean> {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header.trim());
  if (!m) return false;
  const t = Number(m[1]);
  if (Math.abs(nowMs / 1000 - t) > toleranceS) return false;
  return (await hmacHexWith(secret, `${t}.${body}`)) === m[2];
}

export async function sendWebhook(
  env: Env,
  cfg: WebhookConfig,
  p: DeliveryPayload,
  deliveryId: string,
  fetcher: typeof fetch = fetch,
): Promise<SendOutcome> {
  // R-OUT-1/2 again at send time: DNS may have changed since the URL was saved.
  const problem = await checkOutboundUrl(env, cfg.url, fetcher);
  if (problem) return { ok: false, status: null, error: problem, durationMs: 0 };
  const body = webhookBody(p);
  const r = await sendRequest(
    cfg.url,
    {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": WEBHOOK_USER_AGENT,
        [SIGNATURE_HEADER]: await signatureHeader(cfg.secret, body),
        "X-WebfreeForm-Delivery": deliveryId,
      },
    },
    fetcher,
  );
  // 410 Gone: the receiver says the endpoint no longer exists. Everything else may be temporary.
  return { ok: r.ok, status: r.status, error: r.error, durationMs: r.durationMs, permanent: r.status === 410, retryAfter: r.retryAfter };
}
