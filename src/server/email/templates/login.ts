import { htmlEmail, type RenderedEmail } from "./layout";

/** Magic sign-in / sign-up link. Fixed wording; the only variable parts are the app name and the link. */
export function loginEmail(input: { appName: string; url: string; isSignup: boolean; minutes: number }): RenderedEmail {
  const subject = input.isSignup ? `Finish creating your ${input.appName} account` : `Your ${input.appName} sign-in link`;
  const intro = input.isSignup
    ? `Someone (hopefully you) asked to create a ${input.appName} account with this email address.`
    : `Someone (hopefully you) asked to sign in to ${input.appName} with this email address.`;
  const action = input.isSignup ? "Create my account" : "Sign in";
  const expiry = `The link works once and expires in ${input.minutes} minutes.`;
  const ignore = "If you did not ask for this, you can ignore this email. Nothing happens until the link is used.";
  const text = [intro, "", `${action}: ${input.url}`, "", expiry, ignore].join("\n");
  const html = htmlEmail({
    appName: input.appName,
    paragraphs: [intro, expiry],
    cta: { label: action, url: input.url },
    footer: [ignore],
  });
  return { subject, text, html };
}
