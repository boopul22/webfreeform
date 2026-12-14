/** A user-facing error: the router turns it into { ok: false, error, field } with the given status. */
export class AppError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 410 | 429,
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}

export const bad = (message: string, field?: string) => new AppError(400, message, field);
export const notFound = (what = "Not found.") => new AppError(404, what);

/** Trim a string input; empty becomes null. Throws when longer than max. */
export function optText(v: unknown, max: number, field: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw bad("Invalid value.", field);
  const s = v.replace(/[\r\n\t]+/g, " ").trim();
  if (!s) return null;
  if (s.length > max) throw bad(`Keep this under ${max} characters.`, field);
  return s;
}

export function optUrl(v: unknown, field: string): string | null {
  const s = optText(v, 2048, field);
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw bad("Enter a full URL starting with https://", field);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw bad("Only http and https URLs are allowed.", field);
  if (u.username || u.password) throw bad("URLs with a username or password are not allowed.", field);
  return u.toString();
}

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
export function normEmail(v: unknown, field = "email"): string {
  if (typeof v !== "string") throw bad("Enter your email address.", field);
  const s = v.trim().toLowerCase();
  if (!s || s.length > 254 || !EMAIL_RE.test(s)) throw bad("Enter a valid email address.", field);
  return s;
}
