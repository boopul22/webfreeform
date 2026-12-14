import { esc } from "./layout";

/**
 * Autoresponse to the person who submitted a form (WP1, T03, R-MAIL-10). Our fixed layout: the owner's subject
 * and intro text only (validated: plain text, no links, length-capped), no images, no logo, no copy of the
 * submitted fields, no {field:x} tokens (a submitter must not be able to put words into mail sent to someone
 * else). The footer with the block link is a safety control and cannot be removed.
 */
export interface AutoresponseInput {
  appName: string;
  /** Owner text, already validated by updateFormSettings (autoresponderTextProblem). */
  subject: string;
  intro: string | null;
  /** null when the form name is not safe to show a stranger (it looks like a link). */
  formName: string | null;
  /** Host of the form's website, if the owner set one. Display only. */
  siteHost: string | null;
  blockUrl: string | null;
}

/** Owner text placed in a mail to a stranger: controls and bidi overrides out, line breaks kept, capped. */
export function cleanOwnerText(s: string, max: number): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

export const DEFAULT_AUTORESPONSE_INTRO = "Thanks for getting in touch. We have your message and will reply soon.";

export function autoresponseEmail(input: AutoresponseInput): { subject: string; text: string; html: string } {
  const subject = cleanOwnerText(input.subject, 150).replace(/\n+/g, " ") || "We received your message";
  const intro = (input.intro ? cleanOwnerText(input.intro, 1000) : "") || DEFAULT_AUTORESPONSE_INTRO;
  const form = input.formName ? `the form "${cleanOwnerText(input.formName, 120).replace(/\n+/g, " ")}"` : "a form";
  const where = input.siteHost ? `${form} on ${input.siteHost}` : form;
  const why = `You received this because someone submitted ${where} with this email address.`;
  const notYou = "Not you? Block these emails";
  const sentBy = `Sent automatically by ${input.appName} for the owner of this form.`;

  const text = [
    intro,
    "",
    "--",
    why,
    ...(input.blockUrl ? [`${notYou}: ${input.blockUrl}`] : []),
    sentBy,
  ].join("\n");

  const small = "margin:0 0 6px;font-size:12px;line-height:1.5;color:#737067";
  const html =
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.55;color:#16150f;max-width:520px">` +
    `<p style="margin:0 0 24px;white-space:pre-wrap">${esc(intro)}</p>` +
    `<hr style="border:0;border-top:1px solid #e3e1da;margin:0 0 14px">` +
    `<p style="${small}">${esc(why)}` +
    (input.blockUrl ? ` <a href="${esc(input.blockUrl)}" style="color:#57544c">${esc(notYou)}</a>.` : "") +
    `</p>` +
    `<p style="${small}">${esc(sentBy)}</p>` +
    `</div>`;
  return { subject, text, html };
}

/**
 * To the form owner, once, when someone who got an autoresponse blocked it: we switch the autoresponder off at
 * the first complaint (T03). Plain layout; the form name is escaped.
 */
export function autoresponderOffEmail(input: { appName: string; formName: string; dashboardUrl: string | null }): {
  subject: string;
  text: string;
  html: string;
} {
  const name = cleanOwnerText(input.formName, 120).replace(/\n+/g, " ");
  const subject = `Autoresponder switched off for ${name}`.slice(0, 150);
  const p1 = `Someone who got an autoresponse from "${name}" used the block link in it. They said they did not submit the form, so we switched the autoresponder off for this form.`;
  const p2 =
    "This usually means a bot or a stranger typed someone else's address into your form. Check that the form has a captcha, then switch the autoresponder back on in the form's settings. That address will not get autoresponses again.";
  const text = [p1, "", p2, ...(input.dashboardUrl ? ["", `Your forms: ${input.dashboardUrl}`] : [])].join("\n");
  const html =
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.5;color:#16150f;max-width:520px">` +
    `<p style="margin:0 0 20px;font-weight:700;font-size:17px">${esc(input.appName)}</p>` +
    `<p style="margin:0 0 16px">${esc(p1)}</p><p style="margin:0 0 16px">${esc(p2)}</p>` +
    (input.dashboardUrl ? `<p style="margin:0 0 16px"><a href="${esc(input.dashboardUrl)}" style="color:#1a7256">Open your forms</a></p>` : "") +
    `</div>`;
  return { subject, text, html };
}
