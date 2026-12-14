import { errorCodes, hostnameOf, siteverify, type VerifyOptions, type VerifyResult } from "./types";

export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare Turnstile server-side validation. */
export async function verifyTurnstile(opts: VerifyOptions & { idempotencyKey?: string }): Promise<VerifyResult> {
  const body: Record<string, string> = { secret: opts.secret, response: opts.token };
  if (opts.remoteIp) body.remoteip = opts.remoteIp;
  if (opts.idempotencyKey) body.idempotency_key = opts.idempotencyKey;
  const json = await siteverify(TURNSTILE_VERIFY_URL, body, opts);
  if (!json) return { ok: false, reason: "unavailable" };
  return json.success === true ? { ok: true, hostname: hostnameOf(json) } : { ok: false, reason: "invalid", codes: errorCodes(json) };
}
