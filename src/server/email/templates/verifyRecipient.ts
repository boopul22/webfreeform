import { htmlEmail, type RenderedEmail } from "./layout";

/**
 * Recipient verification. Contains no free text written by the account owner (anti-phishing, T04):
 * only the owner's verified login email, fixed wording and the confirmation link.
 */
export function verifyRecipientEmail(input: { appName: string; ownerEmail: string; url: string; hours: number }): RenderedEmail {
  const subject = `Confirm you want to receive form submissions`;
  const intro = `The ${input.appName} account ${input.ownerEmail} wants to send copies of its website form submissions to this address.`;
  const what = "Confirm only if you know this account and want these emails. You can stop them at any time from the link in each notification.";
  const expiry = `The link expires in ${input.hours} hours.`;
  const ignore = "If you do not recognise this, ignore this email and you will receive nothing.";
  const text = [intro, "", what, "", `Confirm: ${input.url}`, "", expiry, ignore].join("\n");
  const html = htmlEmail({
    appName: input.appName,
    paragraphs: [intro, what, expiry],
    cta: { label: "Confirm this address", url: input.url },
    footer: [ignore],
  });
  return { subject, text, html };
}
