import { htmlEmail, type RenderedEmail } from "./layout";

export interface MonthlyReportInput {
  appName: string;
  /** "YYYY-MM" of the month the report covers. */
  period: string;
  submissions: number;
  spam: number;
  emailsSent: number;
  /** Clean submissions in the month before, for the comparison line. */
  previousSubmissions: number;
  activeForms: number;
  dashboardUrl: string;
  preferencesUrl: string;
}

const n = (v: number) => v.toLocaleString("en-US");
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;

/** "2026-11" -> "November 2026". */
export function monthLabel(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

function previousPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 2, 1)).toISOString().slice(0, 7);
}

/** Monthly summary for the account owner. Numbers only: no submission content, no visitor data. */
export function monthlyReportEmail(input: MonthlyReportInput): RenderedEmail {
  const month = monthLabel(input.period);
  const before = monthLabel(previousPeriod(input.period)).split(" ")[0]!;
  const subject = `Your ${input.appName} report for ${month}`;
  const headline =
    input.submissions > 0
      ? `In ${month} your forms received ${plural(input.submissions, "submission")}.`
      : `Your forms didn't receive any submissions in ${month}.`;
  const diff = input.submissions - input.previousSubmissions;
  const compare =
    diff === 0 ? `That's the same as in ${before}.` : `That's ${n(Math.abs(diff))} ${diff > 0 ? "more" : "fewer"} than in ${before}.`;
  const rest = `We also caught ${plural(input.spam, "spam message")} and sent ${plural(input.emailsSent, "notification email")}. You have ${plural(input.activeForms, "active form")}.`;
  const footer = "You get this report once a month. Spam is never counted toward your limit.";
  const optOut = `To stop these reports, turn them off in your preferences: ${input.preferencesUrl}`;
  const text = [`${headline} ${compare}`, "", rest, "", `Dashboard: ${input.dashboardUrl}`, "", footer, optOut].join("\n");
  const html = htmlEmail({
    appName: input.appName,
    paragraphs: [`${headline} ${compare}`, rest],
    cta: { label: "Open dashboard", url: input.dashboardUrl },
    footer: [footer, optOut],
  });
  return { subject, text, html };
}
