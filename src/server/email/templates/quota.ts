import { htmlEmail, type RenderedEmail } from "./layout";

/** Sent to the account owner once when this month's clean submissions reach 80% and once at 100% of the plan limit. */
export function quotaEmail(input: {
  appName: string;
  used: number;
  limit: number;
  planName: string;
  url: string;
  /** Account preferences page, where these alerts can be turned off. */
  preferencesUrl?: string;
  reached: boolean;
}): RenderedEmail {
  const pct = input.reached ? 100 : 80;
  const subject = input.reached
    ? `Your forms reached this month's ${input.limit.toLocaleString("en-US")} submission limit`
    : `You have used ${pct}% of this month's submissions`;
  const intro = `Your ${input.planName} plan includes ${input.limit.toLocaleString("en-US")} submissions a month. Your forms have received ${input.used.toLocaleString("en-US")} so far this month.`;
  const what = input.reached
    ? "New submissions are now refused until the 1st of next month (UTC). Visitors see a message that the form is not accepting submissions right now. Spam does not count toward the limit."
    : "When the limit is reached, new submissions are refused until the 1st of next month (UTC). Spam does not count toward the limit.";
  const footer = "You get this email at most twice a month: at 80% and at 100%.";
  const optOut = input.preferencesUrl ? `To stop these emails, turn off usage alerts in your preferences: ${input.preferencesUrl}` : null;
  const text = [intro, "", what, "", `Usage: ${input.url}`, "", footer, ...(optOut ? [optOut] : [])].join("\n");
  const html = htmlEmail({
    appName: input.appName,
    paragraphs: [intro, what],
    cta: { label: "View usage", url: input.url },
    footer: [footer, ...(optOut ? [optOut] : [])],
  });
  return { subject, text, html };
}
