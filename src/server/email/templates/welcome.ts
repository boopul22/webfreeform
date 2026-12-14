import { htmlEmail, type RenderedEmail } from "./layout";

/**
 * Sent once, when a new account gets its first form (owner, 13 Dec 2026). Gives the access key and a form to paste,
 * says how to send a test, and asks the owner to rescue the first notification from spam if it lands there.
 * Fixed wording; the variable parts are the app name, the key and the three URLs.
 */
export function welcomeEmail(input: {
  appName: string;
  accessKey: string;
  submitUrl: string;
  formUrl: string;
  docsUrl: string | null;
}): RenderedEmail {
  const subject = `Your ${input.appName} access key is ready`;
  const intro = `Your account is set up and your first form, "My first form", is ready. Its access key is:`;
  const key = input.accessKey;
  const paste = "Paste this into any page on your site. When someone presses Send, the message is emailed to you:";
  const snippet = [
    `<form action="${input.submitUrl}" method="POST">`,
    `  <input type="hidden" name="access_key" value="${input.accessKey}">`,
    `  <input type="text" name="name" required>`,
    `  <input type="email" name="email" required>`,
    `  <textarea name="message" required></textarea>`,
    `  <button type="submit">Send</button>`,
    `</form>`,
  ].join("\n");
  const test =
    "Then send yourself a test from your own site. If the first notification lands in Spam or Promotions, mark it as not spam: that teaches your inbox to deliver the next ones.";
  const docs = input.docsUrl ? `Guides for React, Next.js, Astro, Vue and more: ${input.docsUrl}` : null;
  const footer = "You get this email once, when your account is created. The access key is safe to put in your page's HTML.";
  const text = [
    intro,
    "",
    key,
    "",
    paste,
    "",
    snippet,
    "",
    test,
    "",
    `Open your form: ${input.formUrl}`,
    ...(docs ? ["", docs] : []),
    "",
    footer,
  ].join("\n");
  const html = htmlEmail({
    appName: input.appName,
    paragraphs: [intro, key, paste],
    code: snippet,
    after: [test, ...(docs ? [docs] : [])],
    cta: { label: "Open your form", url: input.formUrl },
    footer: [footer],
  });
  return { subject, text, html };
}
