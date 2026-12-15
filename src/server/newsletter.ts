import { Hono, type Context } from "hono";
import type { Env } from "./env";
import { readCappedText } from "./parse";

/**
 * POST /newsletter/subscribe: the signup box in the site footer, the dashboard's "email me" card and the opt-in
 * box on the sign-up page. Same-origin JSON {email, placement, website}; `website` is a honeypot.
 * The browser never sees the MailCheap key: this route adds the subscriber with the MAILCHEAP_API_KEY secret.
 * MailCheap sends its own confirm email (double opt-in), so nobody is on the list until they click it.
 * Mounted on every host in src/worker.ts (PUBLIC_API_PREFIXES), so webfreeform.com and app.webfreeform.com both
 * call it same-origin.
 */
export const newsletterRoutes = new Hono<{ Bindings: Env }>();

const MAILCHEAP_URL = "https://news.bipul.online/api/v1/contacts";
const NEWSLETTER = "free-tools";
const SITE_TAG = "webfreeform";
/** Placement tags this site sends. "setup-test" is for the owner's checks with Amazon's test address only. */
export const PLACEMENTS = ["footer", "account", "checkout", "setup-test"] as const;
const TIMEOUT_MS = 8000;
const MAX_BODY = 4 * 1024;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

const MSG = {
  ok: "Almost done! Check your inbox and click the confirm link.",
  bad: "Please check your email address.",
  slow: "Please try again in a minute.",
  down: "Something went wrong, please try again later.",
};

type C = Context<{ Bindings: Env }>;
const reply = (c: C, status: number, message: string) => c.json({ success: status === 200, message }, status as 200);

/** Origins allowed to post here: the site and dashboard hosts (any localhost in development). */
export function allowedOrigin(env: Env, origin: string | null): boolean {
  if (!origin) return true; // same-origin fetches from older browsers can omit it; MailCheap still rate-limits per IP
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (env.ENVIRONMENT === "development" && (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local"))) return true;
  return [env.SITE_HOST, env.APP_HOST].filter(Boolean).some((h) => h!.toLowerCase() === host);
}

export function validEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  return s.length <= 254 && EMAIL_RE.test(s) ? s : null;
}

newsletterRoutes.post("/newsletter/subscribe", async (c: C) => {
  if (!allowedOrigin(c.env, c.req.header("origin") ?? null)) return reply(c, 403, MSG.down);
  const text = await readCappedText(c.req.raw, MAX_BODY);
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return reply(c, 400, MSG.bad);
  }
  // Honeypot filled: a bot. Answer like a success so it learns nothing, and send nothing.
  if (typeof body.website === "string" && body.website.trim() !== "") return reply(c, 200, MSG.ok);
  const email = validEmail(body.email);
  if (!email) return reply(c, 400, MSG.bad);
  const placement = PLACEMENTS.find((p) => p === body.placement) ?? "footer";
  const key = c.env.MAILCHEAP_API_KEY;
  if (!key) return reply(c, 503, MSG.down);

  const ip = c.req.header("cf-connecting-ip") ?? undefined;
  try {
    const res = await fetch(MAILCHEAP_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ newsletter: NEWSLETTER, email, tags: [SITE_TAG, placement], source: SITE_TAG, ...(ip ? { ip } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return reply(c, 200, MSG.ok);
    if (res.status === 400 || res.status === 422) return reply(c, 400, MSG.bad);
    if (res.status === 429) return reply(c, 429, MSG.slow);
    console.error("newsletter: MailCheap answered", res.status);
    return reply(c, 502, MSG.down);
  } catch (err) {
    console.error("newsletter: MailCheap unreachable", err instanceof Error ? err.name : String(err));
    return reply(c, 502, MSG.down);
  }
});
