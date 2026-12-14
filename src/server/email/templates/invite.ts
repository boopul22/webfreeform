import { htmlEmail, type RenderedEmail } from "./layout";

/** One line of plain text: no control or bidi characters, capped (tenant text in our mail, R-MAIL-5). */
const line = (s: string, max = 80) =>
  s
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/**
 * Team invite. The subject names the inviter's verified account email, never the free-text workspace name,
 * so the subject line can't be used to carry an arbitrary message to a stranger.
 */
export function inviteEmail(input: {
  appName: string;
  inviterEmail: string;
  workspaceName: string;
  role: "admin" | "member";
  url: string;
  days: number;
}): RenderedEmail {
  const inviter = line(input.inviterEmail, 254);
  const workspace = line(input.workspaceName);
  const subject = `${inviter} invited you to a team on ${input.appName}`;
  const intro = `${inviter} invited you to join the "${workspace}" team on ${input.appName} as ${input.role === "admin" ? "an admin" : "a member"}.`;
  const what =
    input.role === "admin"
      ? "Admins can read submissions and change forms, settings and integrations."
      : "Members can read forms and their submissions.";
  const how = `Sign in with this email address to accept. The link works for ${input.days} days and only once.`;
  const footer = "If you weren't expecting this, you can ignore this email. Nothing happens unless you accept.";
  const text = [intro, "", what, how, "", `Accept the invite: ${input.url}`, "", footer].join("\n");
  const html = htmlEmail({
    appName: input.appName,
    paragraphs: [intro, what, how],
    cta: { label: "Accept invite", url: input.url },
    footer: [footer],
  });
  return { subject, text, html };
}
