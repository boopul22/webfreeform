export type CaptchaProvider = "turnstile" | "hcaptcha" | "recaptcha";

export type VerifyResult =
  | { ok: true; score?: number; /** Site the token was solved on, as the provider reports it. */ hostname?: string }
  | { ok: false; reason: "invalid" | "unavailable"; codes?: string[] };

export interface VerifyOptions {
  secret: string;
  token: string;
  remoteIp?: string | null;
  /** Injected for tests. Defaults to the global fetch. */
  fetcher?: typeof fetch;
  /** Milliseconds before the provider counts as unavailable. */
  timeoutMs?: number;
}

/**
 * POST a siteverify form and read the JSON. Network errors, timeouts, 5xx and unreadable replies are
 * "unavailable" (null). A 4xx means the provider understood and refused the request (for example an
 * oversized or malformed token), so it is a failed check, never "unavailable": otherwise a crafted token that
 * makes the provider answer 400 would be let through as an outage.
 */
export async function siteverify(url: string, body: Record<string, string>, opts: VerifyOptions): Promise<Record<string, unknown> | null> {
  const f = opts.fetcher ?? fetch;
  try {
    const res = await f(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 3000),
    });
    if (res.status >= 400 && res.status < 500) return { success: false, "error-codes": [`http-${res.status}`] };
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    return json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const hostnameOf = (json: Record<string, unknown>) =>
  typeof json.hostname === "string" && json.hostname.trim() ? json.hostname.trim().toLowerCase() : undefined;

export const errorCodes = (json: Record<string, unknown>) =>
  Array.isArray(json["error-codes"]) ? (json["error-codes"] as unknown[]).map(String) : undefined;
