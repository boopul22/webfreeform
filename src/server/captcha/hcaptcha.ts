import { errorCodes, hostnameOf, siteverify, type VerifyOptions, type VerifyResult } from "./types";

export const HCAPTCHA_VERIFY_URL = "https://api.hcaptcha.com/siteverify";

/** hCaptcha server-side validation. */
export async function verifyHcaptcha(opts: VerifyOptions): Promise<VerifyResult> {
  const body: Record<string, string> = { secret: opts.secret, response: opts.token };
  if (opts.remoteIp) body.remoteip = opts.remoteIp;
  const json = await siteverify(HCAPTCHA_VERIFY_URL, body, opts);
  if (!json) return { ok: false, reason: "unavailable" };
  return json.success === true ? { ok: true, hostname: hostnameOf(json) } : { ok: false, reason: "invalid", codes: errorCodes(json) };
}
