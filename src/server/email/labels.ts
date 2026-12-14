/**
 * Readable field labels for emails (W1-E). Field names stay as they were posted everywhere else (dashboard,
 * exports, API); emails show a humanised label so `pickup_date` reads "Pickup date" and `firstName` reads
 * "First name". The same label is used in the HTML and the text part. Pure functions, no Worker APIs: the
 * dashboard's template preview imports this too.
 */

/** Longest label shown. Field names are at most 200 characters (parse.ts). */
const LABEL_MAX = 120;

/**
 * `pickup_date` -> "Pickup date", `firstName` -> "First name", `contact-email` -> "Contact email",
 * `HTTPReferer` -> "HTTP referer". A name that already has a space and no "_" or "-" ("Full Name") is kept as
 * written. Words in capitals (ID, URL) stay in capitals. Unicode letters are handled (`prénomClient`).
 */
export function humaniseLabel(name: string): string {
  const raw = name.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) return name;
  if (raw.includes(" ") && !/[_-]/.test(raw)) return raw.slice(0, LABEL_MAX);
  const words = raw
    .replace(/[_-]+/g, " ")
    .replace(/(\p{Ll}|\p{Nd})(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, "$1 $2")
    .split(" ")
    .filter(Boolean)
    .map((w) => (w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase() ? w : w.toLowerCase()));
  if (words.length === 0) return raw.slice(0, LABEL_MAX);
  const joined = words.join(" ");
  const first = joined.charAt(0);
  // Uppercase the first character only (keeps "iPhone"-like words in later positions as typed lowercase).
  return (first.toUpperCase() + joined.slice(first.length)).slice(0, LABEL_MAX);
}

/** True for a value that shows nothing: empty or only whitespace. */
export const isEmptyValue = (v: string | null | undefined) => !v || !v.trim();

export interface LabelledField {
  /** The field name as posted. */
  name: string;
  /** What the email shows. */
  label: string;
  value: string;
}

/** Fields in submit order with their email labels. Empty values are left out unless `showEmpty`. */
export function labelledFields(fields: Record<string, string>, showEmpty = false): LabelledField[] {
  const out: LabelledField[] = [];
  for (const [name, value] of Object.entries(fields)) {
    if (!showEmpty && isEmptyValue(value)) continue;
    out.push({ name, label: humaniseLabel(name), value: value ?? "" });
  }
  return out;
}
