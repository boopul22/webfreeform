/**
 * Newsletter consent (Bipul's "free tools" list). The dashboard never holds the MailCheap key: it posts to the
 * same-origin /newsletter/subscribe route (src/server/newsletter.ts), which adds the address; MailCheap then
 * emails a confirm link (double opt-in).
 *
 * Remembered in localStorage, per browser:
 *  - "wff-newsletter:<userId>" = "subscribed" | "dismissed": hides the Dashboard card for good.
 *  - "wff-newsletter-optin" = "pending" | "sent": set on the sign-up page when the (unticked) box was ticked.
 *    "pending" (Google sign-up: no email yet) subscribes the account email after sign-in; "sent" (email link:
 *    already subscribed with the typed address) only hides the card.
 */
export type Placement = "account" | "checkout";

const OPTIN_KEY = "wff-newsletter-optin";
const stateKey = (userId: string) => `wff-newsletter:${userId}`;

const FALLBACK = "Something went wrong, please try again later.";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode or storage off: the card may show again next time, nothing breaks.
  }
}

export async function subscribe(email: string, placement: Placement): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch("/newsletter/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, placement }),
      signal: AbortSignal.timeout(12_000),
    });
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    return { ok: res.ok, message: data?.message ?? FALLBACK };
  } catch {
    return { ok: false, message: FALLBACK };
  }
}

export const newsletterState = (userId: string) => read(stateKey(userId));
export const setNewsletterState = (userId: string, v: "subscribed" | "dismissed") => write(stateKey(userId), v);

/** Sign-up page: remember the ticked box for after sign-in (or forget it when unticked). */
export const setSignupOptIn = (v: "pending" | "sent" | null) => write(OPTIN_KEY, v);

/** After sign-in: finish a sign-up opt-in, if one is waiting. Runs once; the key is cleared first. */
export async function completeSignupOptIn(userId: string, email: string): Promise<void> {
  const v = read(OPTIN_KEY);
  if (!v) return;
  write(OPTIN_KEY, null);
  if (v === "pending") {
    const r = await subscribe(email, "checkout");
    if (!r.ok) return; // the Dashboard card still offers it
  }
  setNewsletterState(userId, "subscribed");
}
