import type { EmailTemplate } from "../../app/features";
import { fillFieldTokens } from "../../app/validation";
import { looksLikeEmail } from "../../parse";
import { fieldsTableHtml, renderCustomHtml } from "../customHtml";
import { isEmptyValue, labelledFields, type LabelledField } from "../labels";
import { esc } from "./layout";

/**
 * Notification email for one recipient (WP1, docs/plan/11-feature-parity.md 1.3). Four fixed presets: every value
 * is escaped, the only links are ours (unsubscribe, signed download links), and the text part is always present.
 * The "plain" preset sends the text part only. W1-D adds "custom": the owner's HTML, run through the allowlist
 * sanitiser in ../customHtml.ts on save and again here; our files list and footer (verified-recipient line and
 * unsubscribe link) are always appended after it, and the text part is still generated from the fields.
 *
 * W1-E (notification polish): readable labels (same in HTML and text), empty fields hidden unless the form shows
 * them, a hidden preheader with the first useful values, a header line (time in UTC and a short submission ID),
 * Reply / View in dashboard / Mark as spam links, and an optional context block (where the form was sent from).
 * Every visitor value is still escaped, and the text part still indents extra lines of a value (textField).
 */

export interface NotificationAttachment {
  filename: string;
  size: number;
  url: string;
}

export interface NotificationInput {
  appName: string;
  formName: string;
  fields: Record<string, string>;
  submittedAt: number;
  /** One-click unsubscribe link for this recipient (footer). */
  unsubscribeUrl?: string | null;
  template?: EmailTemplate;
  /** The form's intro text with {field:x} tokens (owner text, filled and escaped here). */
  introText?: string | null;
  /** Raw visitor IP, only when the form has "show visitor IP" on. */
  visitorIp?: string | null;
  /** Files with signed, expiring download links (never attached, D5). */
  attachments?: NotificationAttachment[];
  /** Cc addresses of this submission, listed on every copy (Bcc addresses never are). */
  ccList?: string[];
  /** W1-D: the form's custom HTML (template "custom"). Sanitised again here after the tokens are filled. */
  customHtml?: string | null;
  /** W1-D: this submission in the dashboard ({{dashboard_link}}). */
  dashboardUrl?: string | null;
  /** W1-E: the submission id; the header line shows its last 8 characters. */
  submissionId?: string | null;
  /** W1-E: list empty fields too (the form's "Show empty fields in emails"). Default: hidden. */
  showEmpty?: boolean;
  /** W1-E: the submitter's address for the Reply link. Ignored unless it looks like one plain address. */
  replyEmail?: string | null;
  /** W1-E: the email's subject, for the Reply link's "Re: ..." subject. */
  subject?: string | null;
  /** W1-E: the submission in the dashboard with the spam action ready. Opening it changes nothing by itself. */
  spamUrl?: string | null;
  /** W1-E: context rows shown under the fields (label, value), only when the form turns them on. */
  context?: ContextRow[] | null;
}

export interface ContextRow {
  label: string;
  value: string;
}

/**
 * One field in the text part. The name stays on one line and every extra line of the value is indented, so a
 * submitter cannot forge lines that look like ours (a fake "Stop these emails:" link, a fake field).
 */
export function textField(name: string, value: string): string {
  const key = name.replace(/[\r\n\u2028\u2029]+/g, " ");
  const lines = value.replace(/\r\n?/g, "\n").split(/[\n\u2028\u2029]/);
  return `${key}: ${lines.join("\n    ")}`;
}

/** Controls, line breaks and bidi overrides out, whitespace collapsed. For values placed inside owner text. */
export function oneLineValue(s: string, max = 200): string {
  return s
    .replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const oneLineFields = (fields: Record<string, string>) => {
  const out: Record<string, string> = Object.create(null);
  for (const [k, v] of Object.entries(fields)) out[k] = oneLineValue(v);
  return out;
};

/** Fill {field:x} tokens in the form's intro text. Values are flattened to one line; the owner's line breaks stay. */
export function fillIntro(intro: string | null | undefined, fields: Record<string, string>): string | null {
  if (!intro || !intro.trim()) return null;
  const filled = fillFieldTokens(intro.replace(/\r\n?/g, "\n"), oneLineFields(fields)).trim();
  return filled || null;
}

/**
 * Notification subject (R-MAIL-4): {field:x} tokens filled, then controls and bidi characters stripped, CR/LF
 * removed, at most 150 characters.
 */
export function notificationSubject(template: string, fields: Record<string, string>): string {
  const filled = fillFieldTokens(template, oneLineFields(fields));
  return oneLineValue(filled, 150) || "New submission";
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

const muted = "color:#6b685f;font-size:12px;line-height:1.5";
const linkColour = "color:#1a7256";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "13 Dec 2026, 09:30 UTC". */
export function receivedAt(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/** The last 8 characters of a submission id, upper case: enough to find it in the dashboard. */
export const shortSubmissionId = (id: string) => oneLineValue(id, 200).slice(-8).toUpperCase();

/** "Received 13 Dec 2026, 09:30 UTC · ID 1A2B3C4D". */
export function headerLine(submittedAt: number, submissionId?: string | null): string {
  const id = submissionId ? shortSubmissionId(submissionId) : "";
  return `Received ${receivedAt(submittedAt)}${id ? ` · ID ${id}` : ""}`;
}

/** Most characters of the hidden preheader. */
export const PREHEADER_MAX = 120;

const NAME_KEYS = ["name", "full_name", "fullname", "full name", "your_name", "your-name", "yourname", "contact_name"];
const FIRST_KEYS = ["first_name", "firstname", "first name", "first-name", "fname", "given_name"];
const LAST_KEYS = ["last_name", "lastname", "last name", "last-name", "lname", "surname", "family_name"];
const EMAIL_KEYS = ["email", "e-mail", "email_address", "emailaddress", "your_email", "your-email", "mail"];
const MESSAGE_KEYS = ["message", "msg", "comments", "comment", "enquiry", "inquiry", "question", "details", "body", "notes", "description", "your-message", "your_message"];

function pick(fields: readonly LabelledField[], keys: readonly string[]): string | null {
  for (const k of keys) {
    const f = fields.find((x) => x.name.trim().toLowerCase() === k && !isEmptyValue(x.value));
    if (f) return f.value;
  }
  return null;
}

/**
 * Inbox preview text: name · email · first line of the message, from the usual field names. When none of those
 * exist, the first few non-empty values. One line, controls and bidi characters removed, at most 120 characters.
 * No boilerplate: an empty string when the submission has nothing to show.
 */
export function preheaderText(fields: Record<string, string>): string {
  const all = labelledFields(fields);
  const first = pick(all, FIRST_KEYS);
  const last = pick(all, LAST_KEYS);
  const name = pick(all, NAME_KEYS) ?? ([first, last].filter(Boolean).join(" ") || null);
  const email = pick(all, EMAIL_KEYS);
  const message = pick(all, MESSAGE_KEYS);
  const firstLine = message
    ?.replace(/\r\n?/g, "\n")
    .split(/[\n\u2028\u2029]/)
    .find((l) => l.trim());
  let parts = [name, email, firstLine].filter((x): x is string => !!x && !!x.trim()).map((x) => oneLineValue(x, PREHEADER_MAX));
  if (parts.length === 0) parts = all.slice(0, 3).map((f) => oneLineValue(f.value, PREHEADER_MAX));
  const joined = parts.filter(Boolean).join(" · ");
  if (joined.length <= PREHEADER_MAX) return joined;
  return `${joined.slice(0, PREHEADER_MAX - 1).trimEnd()}…`;
}

/** mailto: link for the Reply action, or null when the address is not one plain address. */
export function replyMailto(email: string | null | undefined, subject: string | null | undefined): string | null {
  const to = (email ?? "").trim();
  if (!to || !looksLikeEmail(to)) return null;
  const subj = oneLineValue(subject ?? "", 150);
  const re = subj ? (/^re:/i.test(subj) ? subj : `Re: ${subj}`) : "";
  return `mailto:${encodeURIComponent(to).replace(/%40/g, "@")}${re ? `?subject=${encodeURIComponent(re)}` : ""}`;
}

/** Default subject when neither the submission nor the form sets one. Gmail threads only on an identical subject, so
 *  with grouping on it leaves out the sender's name. */
export function defaultNotificationSubject(formName: string, senderName?: string | null, grouping = false): string {
  return `New submission: ${formName}${senderName && !grouping ? ` from ${senderName}` : ""}`;
}

/** Prefix for notifications of the dashboard's "Send test submission" button. */
export const testSubject = (subject: string) => (subject.startsWith("[Test] ") ? subject : `[Test] ${subject}`);

export function renderNotification(input: NotificationInput): { text: string; html?: string } {
  const template: EmailTemplate = input.template ?? "table";
  const shown = labelledFields(input.fields, input.showEmpty === true);
  const when = new Date(input.submittedAt).toUTCString();
  const header = headerLine(input.submittedAt, input.submissionId);
  const unsub = input.unsubscribeUrl ?? null;
  const intro = fillIntro(input.introText, input.fields);
  const files = input.attachments ?? [];
  const cc = (input.ccList ?? []).filter(Boolean);
  const ip = input.visitorIp ? oneLineValue(input.visitorIp, 64) : null;
  const reply = replyMailto(input.replyEmail, input.subject);
  const dash = input.dashboardUrl ?? null;
  const spam = input.spamUrl ?? null;
  const context = (input.context ?? [])
    .map((r) => ({ label: oneLineValue(r.label, 60), value: oneLineValue(r.value, 300) }))
    .filter((r) => r.label && r.value)
    .slice(0, 10);
  const actions = [
    ...(reply ? [["Reply", reply] as const] : []),
    ...(dash ? [["View in dashboard", dash] as const] : []),
    ...(spam ? [["Mark as spam", spam] as const] : []),
  ];
  const noFields = "No fields were filled in.";

  const text = [
    `New submission on "${oneLineValue(input.formName, 200)}"`,
    header,
    "",
    ...(intro ? [intro, ""] : []),
    ...(shown.length ? shown.map((f) => textField(f.label, f.value)) : [noFields]),
    ...(files.length
      ? ["", "Files (download links expire after 7 days):", ...files.map((f) => `  ${oneLineValue(f.filename, 120)} (${formatBytes(f.size)}): ${f.url}`)]
      : []),
    ...(context.length ? ["", "Context:", ...context.map((r) => `  ${r.label}: ${r.value}`)] : []),
    ...(actions.length ? ["", ...actions.map(([label, url]) => `${label}: ${url}`)] : []),
    "",
    ...(ip ? [`Visitor IP: ${ip}`] : []),
    ...(cc.length ? [`Copied to: ${cc.join(", ")}`] : []),
    `Sent by ${input.appName} because this address is a verified recipient of this form.`,
    ...(unsub ? [`Stop these emails: ${unsub}`] : []),
  ].join("\n");

  if (template === "plain") return { text };

  const introHtml = intro
    ? `<p style="margin:0 0 16px;white-space:pre-wrap">${esc(intro)}</p>`
    : "";
  const visible: Record<string, string> = Object.create(null);
  for (const f of shown) visible[f.name] = f.value;
  let body: string;
  const custom = template === "custom" && input.customHtml?.trim() ? input.customHtml : null;
  if (custom) {
    // The owner's markup (W1-D). Our files list and footer are appended after it and cannot be removed.
    body = renderCustomHtml(custom, {
      formName: input.formName,
      submittedAt: when,
      fields: input.fields,
      fieldsTableHtml: fieldsTableHtml(input.fields, input.showEmpty === true),
      dashboardLink: dash,
    });
  } else if (shown.length === 0) {
    body = `<p style="margin:0 0 16px;${muted}">${esc(noFields)}</p>`;
  } else if (template === "minimal") {
    body = shown
      .map(
        (f) =>
          `<div style="margin:0 0 14px"><div style="${muted};text-transform:none">${esc(f.label)}</div>` +
          `<div style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(f.value)}</div></div>`,
      )
      .join("");
  } else if (template === "compact") {
    body =
      `<table style="border-collapse:collapse;font-size:13px;line-height:1.4">` +
      shown
        .map(
          (f) =>
            `<tr><td style="padding:2px 10px 2px 0;color:#555;vertical-align:top;white-space:nowrap">${esc(f.label)}</td>` +
            `<td style="padding:2px 0;white-space:pre-wrap;overflow-wrap:anywhere">${esc(f.value)}</td></tr>`,
        )
        .join("") +
      `</table>`;
  } else {
    body = fieldsTableHtml(visible, true);
  }
  const filesHtml = files.length
    ? `<p style="margin:16px 0 6px"><strong>Files</strong> <span style="${muted}">(links expire after 7 days)</span></p>` +
      `<ul style="margin:0 0 8px;padding-left:18px">` +
      files
        .map((f) => `<li><a href="${esc(f.url)}">${esc(oneLineValue(f.filename, 120))}</a> <span style="${muted}">${esc(formatBytes(f.size))}</span></li>`)
        .join("") +
      `</ul>`
    : "";
  const contextHtml = context.length
    ? `<div style="margin:20px 0 0;padding:12px 0 0;border-top:1px solid #e6e4de;${muted}">` +
      `<div style="font-weight:600;margin:0 0 4px">Context</div>` +
      context.map((r) => `<div style="overflow-wrap:anywhere">${esc(r.label)}: ${esc(r.value)}</div>`).join("") +
      `</div>`
    : "";
  const actionsHtml = actions.length
    ? `<p style="margin:20px 0 0;font-size:14px">` +
      actions.map(([label, url]) => `<a href="${esc(url)}" style="${linkColour};font-weight:600">${esc(label)}</a>`).join(` <span style="color:#b5b2a8">·</span> `) +
      `</p>`
    : "";
  const headerHtml = `<p style="margin:0 0 16px;${muted}">${esc(header)}</p>`;
  const heading = custom
    ? ""
    : (template === "minimal" || template === "compact"
        ? `<p style="margin:0 0 2px">${esc(input.formName)}</p>`
        : `<p style="margin:0 0 2px">New submission on <strong>${esc(input.formName)}</strong></p>`) + headerHtml;
  const pre = preheaderText(input.fields);
  // Hidden preview text. The padding characters keep clients from pulling the first visible words in after it.
  const preheaderHtml = pre
    ? `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:transparent">` +
      `${esc(pre)}${"&#847; &zwnj; ".repeat(20)}</div>`
    : "";
  const meta = [custom ? `${esc(header)}.` : "", ip ? `Visitor IP: ${esc(ip)}.` : "", cc.length ? `Copied to: ${esc(cc.join(", "))}.` : ""]
    .filter(Boolean)
    .join(" ");
  const html =
    preheaderHtml +
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:${template === "compact" ? 14 : 15}px;line-height:1.5;color:#111">` +
    heading +
    (custom ? "" : introHtml) +
    body +
    filesHtml +
    contextHtml +
    actionsHtml +
    `<p style="${muted};margin-top:20px">${meta ? `${meta} ` : ""}Sent by ${esc(input.appName)} because this address is a verified recipient of this form.` +
    (unsub ? ` <a href="${esc(unsub)}" style="color:#6b685f">Unsubscribe</a> from these emails.` : "") +
    `</p>` +
    `</div>`;
  return { text, html };
}
