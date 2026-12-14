/**
 * CSRF guard for state-changing JSON endpoints (/api/app/*, /api/auth/*).
 * 1. A request body must be declared as JSON: a cross-site HTML form cannot send application/json without a CORS preflight,
 *    and we never answer preflights on these routes.
 * 2. If Origin is present it must match the Host the request was sent to. If it is absent (old browsers, curl),
 *    X-Requested-With must be present (also a non-simple header that forces a preflight).
 * 3. Sec-Fetch-Site, when sent, must be same-origin.
 */
export function csrfProblem(req: Request): string | null {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;

  // A body must be declared as JSON. Bodyless calls (DELETE, resend) may omit Content-Type: a cross-site
  // browser request without a body still carries a foreign Origin and is rejected below.
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  const length = req.headers.get("content-length");
  const hasBody = (length !== null && length !== "0") || req.headers.has("transfer-encoding") || type !== "";
  if (hasBody && !type.startsWith("application/json")) return "Requests must be sent as application/json.";

  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return "Cross-site request blocked.";

  const origin = req.headers.get("origin");
  const host = req.headers.get("host") ?? new URL(req.url).host;
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      return "Bad Origin header.";
    }
    if (originHost !== host) return "Cross-origin request blocked.";
    return null;
  }
  if (!req.headers.get("x-requested-with")) return "Missing Origin header.";
  return null;
}
