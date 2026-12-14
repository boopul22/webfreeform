import { errorCodes, hostnameOf, siteverify, type VerifyOptions, type VerifyResult } from "./types";

export const RECAPTCHA_VERIFY_URL = "https://www.google.com/recaptcha/api/siteverify";

/** Google reCAPTCHA v2/v3 server-side validation. v3 responses carry a score, checked against minScore. */
export async function verifyRecaptcha(opts: VerifyOptions & { minScore?: number }): Promise<VerifyResult> {
  const body: Record<string, string> = { secret: opts.secret, response: opts.token };
  if (opts.remoteIp) body.remoteip = opts.remoteIp;
  const json = await siteverify(RECAPTCHA_VERIFY_URL, body, opts);
  if (!json) return { ok: false, reason: "unavailable" };
  if (json.success !== true) return { ok: false, reason: "invalid", codes: errorCodes(json) };
  const score = typeof json.score === "number" ? json.score : undefined;
  if (score !== undefined && score < (opts.minScore ?? 0.5)) return { ok: false, reason: "invalid", codes: ["low-score"] };
  return { ok: true, score, hostname: hostnameOf(json) };
}
