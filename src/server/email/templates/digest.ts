import { labelledFields } from "../labels";
import { esc } from "./layout";
import { oneLineValue, textField } from "./notification";

/**
 * Daily digest email (W1-D): one email listing a day's clean submissions for one recipient of one form. Fixed
 * layout (the custom template is for single notifications), every value escaped, at most a few key fields per
 * submission, a dashboard link per submission, always a text part, the verified-recipient line and an unsubscribe
 * link.
 */

export interface DigestItem {
  id: string;
  submittedAt: number;
  fields: Record<string, string>;
  /** This submission in the dashboard, or null when no dashboard origin is configured. */
  url: string | null;
}

export interface DigestInput {
  appName: string;
  formName: string;
  /** UTC day the digest is for, "YYYY-MM-DD". */
  day: string;
  items: DigestItem[];
  /** Matching submissions not listed (past the list limit). */
  more: number;
  /** True when `more` is a lower bound (the scan limit was reached). */
  moreAtLeast?: boolean;
  /** The form's inbox in the dashboard. */
  inboxUrl: string | null;
  unsubscribeUrl?: string | null;
}

/** Key fields shown per submission, and the most characters of each value. */
export const DIGEST_KEY_FIELDS = 4;
const VALUE_MAX = 160;

/** The first few non-empty fields, with the same readable labels as single notifications (W1-E). */
const keyFields = (fields: Record<string, string>) =>
  labelledFields(fields)
    .slice(0, DIGEST_KEY_FIELDS)
    .map((f) => [oneLineValue(f.label, 60), oneLineValue(f.value, VALUE_MAX)] as const);

export function digestSubject(formName: string, total: number, atLeast = false): string {
  const n = `${atLeast ? "over " : ""}${total} new submission${total === 1 && !atLeast ? "" : "s"}`;
  return oneLineValue(`Daily digest: ${formName} (${n})`, 150);
}

export function renderDigest(input: DigestInput): { subject: string; text: string; html: string } {
  const total = input.items.length + input.more;
  const subject = digestSubject(input.formName, total, input.moreAtLeast);
  const unsub = input.unsubscribeUrl ?? null;
  const moreLine =
    input.more > 0 ? `And ${input.moreAtLeast ? "at least " : ""}${input.more} more. See them all in the dashboard${input.inboxUrl ? `: ${input.inboxUrl}` : "."}` : null;

  const text = [
    `Daily digest for "${oneLineValue(input.formName, 120)}", ${input.day} (UTC)`,
    `${total}${input.moreAtLeast ? "+" : ""} new submission${total === 1 ? "" : "s"}.`,
    "",
    ...input.items.flatMap((it) => [
      `--- ${new Date(it.submittedAt).toUTCString()}`,
      ...keyFields(it.fields).map(([k, v]) => textField(k, v)),
      ...(it.url ? [`Open: ${it.url}`] : []),
      "",
    ]),
    ...(moreLine ? [moreLine, ""] : []),
    `Sent by ${input.appName} because this address is a verified recipient of this form and asked for a daily digest.`,
    ...(unsub ? [`Stop these emails: ${unsub}`] : []),
  ].join("\n");

  const muted = "color:#6b685f;font-size:12px;line-height:1.5";
  const rows = input.items
    .map((it) => {
      const cells = keyFields(it.fields)
        .map(
          ([k, v]) =>
            `<tr><td style="padding:2px 10px 2px 0;color:#555;vertical-align:top;white-space:nowrap">${esc(k)}</td>` +
            `<td style="padding:2px 0;overflow-wrap:anywhere">${esc(v)}</td></tr>`,
        )
        .join("");
      return (
        `<div style="margin:0 0 14px;padding:0 0 12px;border-bottom:1px solid #e6e4de">` +
        `<p style="margin:0 0 4px;${muted}">${esc(new Date(it.submittedAt).toUTCString())}` +
        (it.url ? ` · <a href="${esc(it.url)}" style="color:#1a7256">Open</a>` : "") +
        `</p>` +
        `<table style="border-collapse:collapse;font-size:14px;line-height:1.4">${cells}</table>` +
        `</div>`
      );
    })
    .join("");
  const moreHtml =
    input.more > 0
      ? `<p style="margin:0 0 16px">And ${input.moreAtLeast ? "at least " : ""}${input.more} more. ` +
        (input.inboxUrl ? `<a href="${esc(input.inboxUrl)}" style="color:#1a7256">See them all in the dashboard</a>.` : "See them all in the dashboard.") +
        `</p>`
      : "";
  const html =
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.5;color:#111">` +
    `<p style="margin:0 0 4px">Daily digest for <strong>${esc(input.formName)}</strong></p>` +
    `<p style="margin:0 0 16px;${muted}">${esc(input.day)} (UTC) · ${total}${input.moreAtLeast ? "+" : ""} new submission${total === 1 ? "" : "s"}</p>` +
    rows +
    moreHtml +
    `<p style="${muted};margin-top:20px">Sent by ${esc(input.appName)} because this address is a verified recipient of this form and asked for a daily digest.` +
    (unsub ? ` <a href="${esc(unsub)}" style="color:#6b685f">Unsubscribe</a> from these emails.` : "") +
    `</p></div>`;
  return { subject, text, html };
}
