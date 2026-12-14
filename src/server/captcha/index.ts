import { decryptSecret } from "../crypto";
import type { Env } from "../env";
import { isDev } from "../env";
import { hostMatches, isLocalHost } from "../origin";
import { verifyHcaptcha } from "./hcaptcha";
import { verifyRecaptcha } from "./recaptcha";
import { verifyTurnstile } from "./turnstile";
import type { CaptchaProvider, VerifyResult } from "./types";

export type { CaptchaProvider, VerifyResult } from "./types";

export interface FormCaptcha {
  provider: "none" | CaptchaProvider;
  /** AES-GCM sealed secret from forms.captcha_secret_enc. null = use the platform secret. */
  secretEnc: string | null;
  minScore: number;
}

/** Normalise forms.captcha_provider (app-validated text in the schema). Unknown values mean "none". */
export function toProvider(value: unknown): FormCaptcha["provider"] {
  return value === "turnstile" || value === "hcaptcha" || value === "recaptcha" ? value : "none";
}

/** The token field each provider's widget adds to the form. */
export function tokenFor(provider: CaptchaProvider, raw: Record<string, string>): string {
  const t =
    provider === "turnstile"
      ? raw["cf-turnstile-response"]
      : provider === "hcaptcha"
        ? raw["h-captcha-response"]
        : (raw["g-recaptcha-response"] ?? raw["recaptcha_response"]);
  return (t ?? "").trim();
}

const platformSecret = (env: Env, p: CaptchaProvider) =>
  p === "turnstile" ? env.TURNSTILE_SECRET_KEY : p === "hcaptcha" ? env.HCAPTCHA_SECRET_KEY : env.RECAPTCHA_SECRET_KEY;

export type CaptchaOutcome =
  | { ok: true; skipped?: boolean; unverified?: boolean }
  | { ok: false; message: string };

/** Where a submission came from, to check the token was solved on that site and not harvested elsewhere. */
export interface CaptchaBinding {
  /** Host of the submitting page (Origin, else Referer). null for server-side posts. */
  originHost: string | null;
  /** The form's allowed domains, if it has an allow-list. */
  allowedDomains: string[] | null;
}

/**
 * Does the hostname the provider reports for a token belong to this form? With an allow-list the token must
 * come from an allowed domain; without one it must come from the submitting page's own site. Only the
 * provider's hostname decides the local exemption: the Origin header is the client's to forge, so a request
 * that merely claims to come from localhost is still bound. Answers without a hostname are not bound.
 */
export function captchaHostOk(hostname: string | undefined, binding: CaptchaBinding | undefined): boolean {
  if (!hostname || !binding) return true;
  if (isLocalHost(hostname)) return true; // solved on a local page (owner testing, as checkOrigin allows)
  const origin = binding.originHost?.toLowerCase() ?? null;
  if (binding.allowedDomains && binding.allowedDomains.length > 0) return binding.allowedDomains.some((p) => hostMatches(hostname, p));
  if (origin) return hostMatches(hostname, origin) || hostMatches(origin, hostname);
  return true;
}

/**
 * The providers' published test secrets. They pass (or fail) every token, including the public dummy token, so a
 * form saved with one has no captcha at all while looking protected, and features gated on a captcha (the
 * autoresponder) would be open to scripts. Refused when saved and when verifying, except in development.
 */
const TEST_SECRETS = [
  /^[123]x0{30,34}AA$/, // Cloudflare Turnstile
  /^0x0{40}$/, // hCaptcha
  /^6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe$/, // Google reCAPTCHA
];
export const isCaptchaTestSecret = (secret: string): boolean => TEST_SECRETS.some((re) => re.test(secret.trim()));

export const CAPTCHA_FAILED = "Captcha verification failed. Please complete the captcha and try again.";
export const CAPTCHA_MISCONFIGURED = "Captcha is enabled for this form but not set up correctly. Contact the site owner.";

/**
 * Verify the captcha a form requires.
 * - provider "none": skipped.
 * - missing token or provider says invalid: rejected (400).
 * - token solved on another site (provider's hostname does not match the form): rejected (400).
 * - provider unreachable (timeout, 5xx): accepted and marked unverified, so an outage at the provider
 *   does not take every form down. The spam filter still runs.
 * - no usable secret (none stored, no platform secret, or decryption failure): rejected, so a broken
 *   setup is visible to the owner instead of silently letting everything through.
 */
export async function verifyCaptcha(
  env: Env,
  captcha: FormCaptcha,
  raw: Record<string, string>,
  remoteIp: string | null,
  fetcher?: typeof fetch,
  binding?: CaptchaBinding,
): Promise<CaptchaOutcome> {
  if (captcha.provider === "none") return { ok: true, skipped: true };
  const token = tokenFor(captcha.provider, raw);
  if (!token || token.length > 4096) return { ok: false, message: CAPTCHA_FAILED };

  let secret: string | undefined;
  if (captcha.secretEnc) {
    try {
      secret = await decryptSecret(env, captcha.secretEnc);
    } catch {
      console.error("captcha secret decryption failed");
      return { ok: false, message: CAPTCHA_MISCONFIGURED };
    }
  } else secret = platformSecret(env, captcha.provider);
  if (!secret) return { ok: false, message: CAPTCHA_MISCONFIGURED };
  if (!isDev(env) && isCaptchaTestSecret(secret)) {
    console.warn(`captcha ${captcha.provider}: form uses the provider's test secret; rejected`);
    return { ok: false, message: CAPTCHA_MISCONFIGURED };
  }

  const opts = { secret, token, remoteIp, fetcher };
  let result: VerifyResult;
  if (captcha.provider === "turnstile") result = await verifyTurnstile(opts);
  else if (captcha.provider === "hcaptcha") result = await verifyHcaptcha(opts);
  else result = await verifyRecaptcha({ ...opts, minScore: captcha.minScore });

  if (result.ok) {
    // Dev skips the binding: provider test keys report a fixed hostname (for example example.com).
    if (isDev(env) || captchaHostOk(result.hostname, binding)) return { ok: true };
    console.warn(`captcha ${captcha.provider} token solved on ${result.hostname}, not on this form's site; rejected`);
    return { ok: false, message: CAPTCHA_FAILED };
  }
  if (result.reason === "unavailable") {
    console.warn(`captcha provider ${captcha.provider} unavailable; accepting as unverified`);
    return { ok: true, unverified: true };
  }
  return { ok: false, message: CAPTCHA_FAILED };
}
