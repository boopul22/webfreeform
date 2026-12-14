import type { Env } from "../env";

/**
 * Tokens for uploads (R-WEB-5, T34).
 *
 * Upload token (GET /upload -> POST /upload/:token): 32 random bytes, base64url (43 chars). Only its SHA-256 is
 * stored (uploads.upload_token_hash). Single use, valid for 30 minutes, bound to one uploads row, which holds the
 * form, the declared size and the declared file name (and so the type).
 *
 * Download token (GET /files/:token): `<form_id>.<upload_id>.<exp>.<purpose>.<sig>`, where sig is
 * HMAC-SHA256 over `files:v1|f/<form_id>/<upload_id>|<exp>|<purpose>` with a key derived from SECRET_KEY by HKDF
 * (so it is never the same key as the other HMAC uses). Checked with crypto.subtle.verify (constant time).
 * Lifetime: at most 7 days (email links); the dashboard gets 5-minute links through its redirect route.
 */

export type DownloadPurpose = "mail" | "app" | "api";
const PURPOSES = new Set<DownloadPurpose>(["mail", "app", "api"]);

export const UPLOAD_TOKEN_TTL_MS = 30 * 60_000;
export const MAX_DOWNLOAD_TTL_MS = 7 * 86_400_000;
export const DOWNLOAD_TTL_MS: Record<DownloadPurpose, number> = {
  mail: MAX_DOWNLOAD_TTL_MS,
  app: 5 * 60_000,
  api: 60 * 60_000,
};

const enc = new TextEncoder();
export const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const UPLOAD_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const UPLOAD_ID_RE = /^upl_[0-9A-Z]{26}$/;
const FORM_ID_RE = /^frm_[0-9A-Za-z]{1,40}$/;

/** A fresh upload token: 32 random bytes. */
export function newUploadToken(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashToken(token: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(token)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const keys = new Map<string, Promise<CryptoKey>>();
function filesKey(secret: string): Promise<CryptoKey> {
  let k = keys.get(secret);
  if (!k) {
    k = crypto.subtle
      .importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"])
      .then((base) =>
        crypto.subtle.deriveKey(
          { name: "HKDF", hash: "SHA-256", salt: enc.encode("webfreeform"), info: enc.encode("files:v1") },
          base,
          { name: "HMAC", hash: "SHA-256", length: 256 },
          false,
          ["sign", "verify"],
        ),
      );
    keys.set(secret, k);
  }
  return k;
}

export const r2KeyFor = (formId: string, uploadId: string) => `f/${formId}/${uploadId}`;
const message = (formId: string, uploadId: string, exp: number, purpose: DownloadPurpose) =>
  enc.encode(`files:v1|${r2KeyFor(formId, uploadId)}|${exp}|${purpose}`);

export async function signDownload(
  env: Pick<Env, "SECRET_KEY">,
  formId: string,
  uploadId: string,
  purpose: DownloadPurpose,
  now = Date.now(),
  ttlMs = DOWNLOAD_TTL_MS[purpose],
): Promise<string> {
  const exp = Math.floor((now + Math.min(ttlMs, MAX_DOWNLOAD_TTL_MS)) / 1000);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await filesKey(env.SECRET_KEY), message(formId, uploadId, exp, purpose)));
  return `${formId}.${uploadId}.${exp.toString(36)}.${purpose}.${b64url(sig)}`;
}

export interface VerifiedDownload {
  formId: string;
  uploadId: string;
  exp: number;
  purpose: DownloadPurpose;
}

/** The upload a download token was issued for, or null when it is malformed, forged or expired. */
export async function verifyDownload(env: Pick<Env, "SECRET_KEY">, token: unknown, now = Date.now()): Promise<VerifiedDownload | null> {
  if (typeof token !== "string" || token.length > 200) return null;
  const parts = token.split(".");
  if (parts.length !== 5) return null;
  const [formId, uploadId, exp36, purpose, sig] = parts as [string, string, string, DownloadPurpose, string];
  if (!FORM_ID_RE.test(formId) || !UPLOAD_ID_RE.test(uploadId) || !PURPOSES.has(purpose)) return null;
  if (!/^[0-9a-z]{1,10}$/.test(exp36) || !/^[A-Za-z0-9_-]{43}$/.test(sig)) return null;
  const exp = parseInt(exp36, 36);
  const nowS = Math.floor(now / 1000);
  if (!Number.isFinite(exp) || exp < nowS) return null;
  // A token that claims to live longer than the maximum was not made by us (or the clock moved): refuse.
  if (exp - nowS > MAX_DOWNLOAD_TTL_MS / 1000 + 60) return null;
  let sigBytes: Uint8Array<ArrayBuffer>;
  try {
    sigBytes = unb64url(sig);
  } catch {
    return null;
  }
  const ok = await crypto.subtle.verify("HMAC", await filesKey(env.SECRET_KEY), sigBytes, message(formId, uploadId, exp, purpose));
  return ok ? { formId, uploadId, exp, purpose } : null;
}
