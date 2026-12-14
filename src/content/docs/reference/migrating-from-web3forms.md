---
title: Migrating From Web3Forms
description: Migrate from Web3Forms in two lines. Swap the endpoint and access key, keep your field names, then test, with a field map, checklist and rollback plan.
section: Reference
order: 2
navTitle: From Web3Forms
seoTitle: "Migrate From Web3Forms In Two Lines | WebfreeForm"
updated: 2026-12-14
---

<!-- Web3Forms facts checked 2026-12-13 against https://web3forms.com/llms.txt (endpoint, plans, hCaptcha on Free),
     https://docs.web3forms.com/getting-started/troubleshooting.md (JSON for fetch) and the data in
     src/components/pages/compare/data.ts. -->

To migrate from Web3Forms, change the form's endpoint and replace the Web3Forms access key with a WebfreeForm one. WebfreeForm accepts the same field names and returns compatible responses, so most forms move over with those two edits and a test. This guide covers the change for plain HTML and for JavaScript, every field and how it maps, the few things that behave differently, a test plan and how to roll back.

WebfreeForm is an independent project and is not affiliated with Web3Forms. Web3Forms details here were checked against its public docs on 13 December 2026. If you're still deciding, read [WebfreeForm vs Web3Forms](/compare/web3forms) first.

## Before You Start

You need three things:

- A WebfreeForm account and a form. [Get a free access key](https://app.webfreeform.com/login?signup=1), create a form and copy the key from its Setup tab. Your sign-up address is confirmed when you sign in, so notifications can go there straight away.
- Access to the page that holds your form, whether that's an HTML file, a template or a component.
- A few minutes to send test submissions once the change is live.

Leave your Web3Forms account alone for now. You'll want the old key if you need to roll back.

## The Two-Line Change

A Web3Forms form moves over with two edits and one test submission. Every other field, including the subject, the redirect and the honeypot, stays exactly where it is.

<figure class="wff-figure"><img src="/images/docs/reference/migrating-from-web3forms/migrate-from-web3forms-before-after-1600.webp" srcset="/images/docs/reference/migrating-from-web3forms/migrate-from-web3forms-before-after-800.webp 800w, /images/docs/reference/migrating-from-web3forms/migrate-from-web3forms-before-after-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="Before and after of a form migrated from Web3Forms: the endpoint and access key lines change, then a test passes." width="1600" height="900" loading="lazy" decoding="async"><figcaption>Only the endpoint and the access key change. A test submission then confirms the form works.</figcaption></figure>

1. Change the endpoint. Replace the Web3Forms submit URL, `https://api.web3forms.com/submit`, with `https://api.webfreeform.com/submit`.
2. Change the key. Replace the value of `access_key` with your WebfreeForm access key.

Here is a typical Web3Forms contact form before the change:

```html
<form action="https://api.web3forms.com/submit" method="POST">
  <input type="hidden" name="access_key" value="YOUR_WEB3FORMS_KEY" />
  <input type="hidden" name="subject" value="New message from my site" />
  <input type="hidden" name="redirect" value="https://example.com/thanks" />
  <input type="text" name="name" required />
  <input type="email" name="email" required />
  <textarea name="message" required></textarea>
  <input type="checkbox" name="botcheck" style="display:none" />
  <button type="submit">Send</button>
</form>
```

And after. Only the first two lines changed:

```html
<form action="https://api.webfreeform.com/submit" method="POST">
  <input type="hidden" name="access_key" value="YOUR_ACCESS_KEY" />
  <input type="hidden" name="subject" value="New message from my site" />
  <input type="hidden" name="redirect" value="https://example.com/thanks" />
  <input type="text" name="name" required />
  <input type="email" name="email" required />
  <textarea name="message" required></textarea>
  <input type="checkbox" name="botcheck" style="display:none" />
  <button type="submit">Send</button>
</form>
```

If you'd rather keep the key out of the body, `https://api.webfreeform.com/submit/YOUR_ACCESS_KEY` works too. When a key is in both places, the one in the URL wins.

## Forms Sent With JavaScript

If your site posts with `fetch`, change the URL there as well. Web3Forms' troubleshooting page recommends JSON for JavaScript requests, and WebfreeForm accepts the same JSON body, so the rest of your code can stay.

Before:

```js
const res = await fetch("https://api.web3forms.com/submit", {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify({ access_key: "YOUR_WEB3FORMS_KEY", ...Object.fromEntries(new FormData(form)) }),
});
```

After:

```js
const res = await fetch("https://api.webfreeform.com/submit", {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify({ access_key: "YOUR_ACCESS_KEY", ...Object.fromEntries(new FormData(form)) }),
});
const result = await res.json();
status.textContent = result.success ? "Thanks! Message sent." : result.message;
```

Code that checks `result.success` and shows `result.message` keeps working. Don't compare the message text itself: ours says `"Form submitted successfully"`, because the email is queued rather than already sent. Every response and error is listed in the [JavaScript guide](/docs/forms/javascript) and the [submit API reference](/docs/reference/submit-api).

## Field Mapping

Every field Web3Forms documents for a basic form has a direct match, so you won't rename anything:

| Web3Forms field | WebfreeForm field | What changes |
|---|---|---|
| `access_key` (or `apikey`) | `access_key` (or `apikey`) | Only the value. Use your WebfreeForm key. |
| `subject` | `subject` | Nothing. One line, up to 200 characters. |
| `from_name` | `from_name` | Nothing. Sets the sender name; the sending address is always ours. |
| `email` | `email` | Nothing. Becomes the Reply-To when it holds a valid address. |
| `replyto` | `replyto` | Nothing. Overrides `email` as the Reply-To. |
| `redirect` | `redirect` | Must be a full URL on the same site as the form, or set one in the form's settings. |
| `botcheck` | `botcheck` | Nothing. Keep it hidden and empty. |
| `h-captcha-response` | `h-captcha-response` | Needs your own hCaptcha keys (see below). |
| `g-recaptcha-response`, `cf-turnstile-response` | Same names | Paste the secret into the form's settings. |
| `ccemail` | `ccemail` | Switch it on in the form's **Email notifications** settings. It only copies to your own verified linked emails; any other address is ignored. |
| `webhook` | `webhook` | Switch it on in the form's settings. The value must match a webhook already added to the form. See [the `webhook` field](/docs/forms/reserved-fields#webhook). |
| File inputs | File inputs | Switch on **Accept file uploads** for the form. Up to 5 files and 10 MB per submission. See [File uploads](/docs/features/file-uploads). |

Checkbox values are joined with commas and nameless fields are dropped, as on Web3Forms. The full list is in the [field reference](/docs/forms/reserved-fields).

## What Behaves Differently

| Topic | WebfreeForm behaviour |
|---|---|
| Recipients | Up to 2 verified addresses per form on Free, 5 on Pro. Each one confirms by email first and gets its own copy. |
| Captchas | Turnstile, hCaptcha and reCAPTCHA v3 on every plan, with your own keys. Web3Forms' Free plan offers hCaptcha with a shared site key; here you create a site in your own hCaptcha account and paste the secret into the form's **Spam protection** settings. See [Spam protection](/docs/features/spam-protection#captchas). |
| Allowed domains and CSV export | Included in Free. |
| Monthly limit | 500 submissions a month on Free, then `429` until the 1st of next month (UTC). Spam doesn't count. See [pricing](/pricing). |
| Submission history | 30 days on Free, spam 7 days, then deleted. Export to CSV to keep anything longer. |
| Autoresponder | On every plan, Free included. It needs a captcha on the form and has a daily limit. See [Autoresponder](/docs/features/autoresponder). |
| Hosting | Open source under AGPL-3.0. You can [run your own copy](/self-host) on Cloudflare. |
| Submissions API | On every plan, Free included. Same endpoints and field names; see [moving API code](#moving-code-that-uses-the-submissions-api). |

Most of these come from one rule: a public form can never cause email to an address that has not opted in. [Email notifications](/docs/features/email-notifications) explains why.

## Moving Code That Uses The Submissions API

If your server reads or creates submissions through the Web3Forms v1 API, three things change: the base URL, the key and, for some clients, the permissions.

1. Create a key in the dashboard under **Account → API keys**. Tick **Read forms** if your code calls `GET /forms`, and **Create submissions** if it posts submissions. A key can also be limited to some forms.
2. Change the base URL from `https://api.web3forms.com/v1` to `https://api.webfreeform.com/v1`.
3. Put the new key in the `Authorization: Bearer` header, in the same place as your old one. Never put it in a URL: a key seen in a query string is revoked at once.

Endpoints, response fields, cursors and error codes stay the same, so the rest of the code can stay too. Our list endpoint returns inbox submissions only, `cc` reaches only your own verified addresses, and attachments follow our upload limits. The [Submissions API reference](/docs/reference/submissions-api#coming-from-web3forms) lists every difference.

## Test The Migration

Do this right after the change goes live, from the real page rather than a local copy, so allowed domains and redirects are tested too.

1. Open the live page in a private window and fill the form in as a visitor would, using a real email address.
2. Submit it and check that you land on your thank-you page (HTML posts) or see your success message (JavaScript).
3. Check the inbox of every recipient. The notification should show your subject and have the visitor's address as Reply-To.
4. Open the form in the dashboard and confirm the submission is in the Inbox tab, not Spam.
5. If you use a captcha, submit once without completing it and confirm the form refuses the post.
6. If you added allowed domains, make sure the live domain is on the list; a missing domain returns `403`.
7. Search your page source and repository for the old Web3Forms key and remove it once you're happy.

If the email lands in junk, see [Contact form emails going to spam](/docs/help/emails-in-spam). Any error message is explained in the [FAQ and troubleshooting](/docs/help/faq).

## How To Roll Back

The change is two lines, so rolling back is the same two lines in reverse: put back the Web3Forms URL and your old key, and redeploy. Nothing in your Web3Forms account changes when a page stops posting to it.

To keep that option open, don't delete your Web3Forms form until the new one has handled real traffic for a week or two. If your site is in Git, the commit that made the switch is the one to revert. If you use a CDN, purge the page's cache after a rollback so visitors get the old form straight away.

## Frequently Asked Questions

### Do I Need A New Access Key?

Yes. A Web3Forms key only works on Web3Forms. Create a form in the WebfreeForm dashboard and use its key in the same `access_key` field.

### Will My Old Submissions Move Over?

No. Moving the form only changes where new submissions go. Anything already stored stays with Web3Forms under its own rules.

### Can I Move One Form At A Time?

Yes. Each form posts to one service, so you can move a single form, check it, and move the rest later.

### Does My hCaptcha Widget Still Work?

The widget and its `h-captcha-response` field stay the same, but the keys change. Web3Forms' Free plan lets you use a shared hCaptcha site key. WebfreeForm checks tokens against your own hCaptcha account, so create a site there, put its site key in the widget and paste the secret into the form's spam settings. Until you do, the token field is removed and ignored, and the honeypot and content filter still run.

### Why Am I Getting A 403 After Switching?

The form has allowed domains and the request came from a site that isn't on the list, or from a tool that sent no `Origin` or `Referer`. Add the domain in the form's settings, or post from the browser.

## Related

- [WebfreeForm vs Web3Forms](/compare/web3forms), a dated side-by-side comparison.
- [Field reference](/docs/forms/reserved-fields)
- [Migrating from Formspree](/docs/reference/migrating-from-formspree)
- [FAQ and troubleshooting](/docs/help/faq)
