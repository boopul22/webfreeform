import { isDev, type Env } from "../env";

/** Dashboard origin for links in emails (same rule as the monthly report): APP_ORIGIN, APP_HOST, dev SPA, else none. */
export function dashboardOrigin(env: Env): string | null {
  if (env.APP_ORIGIN) return new URL(env.APP_ORIGIN).origin;
  if (env.APP_HOST) return `https://${env.APP_HOST}`;
  return isDev(env) ? "http://localhost:5173" : null;
}

/** A form's inbox in the dashboard. */
export const formDashboardUrl = (origin: string, formId: string) => `${origin}/forms/${encodeURIComponent(formId)}/submissions`;

/** One submission opened in the dashboard (the inbox's ?s= parameter). */
export const submissionDashboardUrl = (origin: string, formId: string, submissionId: string) =>
  `${formDashboardUrl(origin, formId)}?s=${encodeURIComponent(submissionId)}`;

/**
 * The submission in the dashboard with the "Mark as spam" button ready (W1-E, the email's spam link). Opening it
 * changes nothing: the owner still presses the button, so a mail scanner that follows links cannot move anything.
 */
export const submissionSpamUrl = (origin: string, formId: string, submissionId: string) =>
  `${submissionDashboardUrl(origin, formId, submissionId)}&action=spam`;
