---
title: Migrating From Formspree
description: Migrate from Formspree by changing the action URL, adding an access key and renaming special fields. Before/after code, field map, tests and rollback.
section: Reference
order: 3
navTitle: From Formspree
seoTitle: "Migrate From Formspree: Field Mapping | WebfreeForm"
updated: 2026-12-13
---

<!-- Formspree facts checked 2026-12-13 against help.formspree.io: building-your-form/special-fields, email-reply-to-address,
     email-subject-line, honeypot-spam-filtering, form-and-project-settings/thank-you-redirect, api-errors/form-not-found,
     building-your-form/submit-forms-with-javascript-ajax; plans from https://formspree.io/plans. -->

To migrate from Formspree, point your form at the WebfreeForm endpoint, add a hidden access key and rename a few special fields. A Formspree form posts to a per-form URL such as `https://formspree.io/f/<form id>`; WebfreeForm uses one endpoint and a key that says which form a post belongs to. Most Formspree contact forms move over with two or three edits.

This guide shows the change for plain HTML and for JavaScript, maps every Formspree special field, lists what behaves differently, and ends with a test plan, rollback steps and answers to common questions. WebfreeForm is an independent project and is not affiliated with Formspree. Formspree details were checked against its help centre and plans page on 13 December 2026. To compare the two services first, see [WebfreeForm vs Formspree](/compare/formspree).

## 1. Get An Access Key

[Get a free access key](https://app.webfreeform.com/login?signup=1): sign up, create a form and copy the access key from the Setup tab. The key is public by design: it only lets someone send to your form. It can't read submissions or change settings.

Notifications go only to addresses that confirmed they want them. Your sign-up address is confirmed when you sign in. If your Formspree form sent to more than one linked email, add each one under Linked emails (up to 2 per form on Free, 5 on Pro); each person clicks a confirmation link before they receive anything.

## 2. Change The Action

Here is a typical Formspree contact form, including some of the older underscore fields you may still have:

```html
<form action="https://formspree.io/f/YOUR_FORM_ID" method="POST">
  <input type="hidden" name="_subject" value="New message from my site" />
  <input type="hidden" name="_next" value="https://example.com/thanks" />
  <input type="text" name="name" required />
  <input type="email" name="email" required />
  <textarea name="message" required></textarea>
  <input type="text" name="_gotcha" style="display:none" />
  <button type="submit">Send</button>
</form>
```

The same form on WebfreeForm. The `action` changes, the key is added, and the three underscore fields are renamed:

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

If you prefer a key in the URL, like Formspree's form ID, `https://api.webfreeform.com/submit/YOUR_ACCESS_KEY` works too and needs no hidden field.

## 3. Rename The Special Fields

Formspree's current docs use plain `email` and `subject` fields, and both work the same way here. Older Formspree forms often use underscore names instead. WebfreeForm does not treat underscore names as settings, so a field called `_subject` would arrive as ordinary content and show up in your email. Most older forms need three renames: `_gotcha`, `_next` and `_subject`.

<figure class="wff-figure"><img src="/images/docs/reference/migrating-from-formspree/migrate-from-formspree-field-mapping-1600.webp" srcset="/images/docs/reference/migrating-from-formspree/migrate-from-formspree-field-mapping-800.webp 800w, /images/docs/reference/migrating-from-formspree/migrate-from-formspree-field-mapping-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="Formspree field mapping for migration: _gotcha becomes botcheck, _next becomes redirect and _subject becomes subject." width="1600" height="900" loading="lazy" decoding="async"><figcaption>The three renames most older Formspree forms need. Plain fields such as name and message stay as they are.</figcaption></figure>

The full mapping, including the fields with no equivalent:

| Field in your Formspree form | WebfreeForm field | Notes |
|---|---|---|
| `email` (or the older `_replyto`) | `email`, or `replyto` | `email` becomes the Reply-To when it holds a valid address. A `replyto` field overrides it. |
| `subject` (or the older `_subject`) | `subject` | One line, up to 200 characters. |
| `_gotcha` | `botcheck` | Honeypot. Keep it hidden and empty. |
| `_next` (older forms) | `redirect` | Formspree now sets the thank-you redirect in its form settings. Here you can save it in the form's settings or send `redirect`, an absolute URL on the same host as the form's page. |
| `_language` | none | Our thank-you and error pages are in English only. Remove it. |
| `_cc` (older forms) | `ccemail` | Switch it on in the form's **Email notifications** settings. It only copies to your own verified linked emails, so add other people as verified recipients instead. |
| `name`, `message` and your other fields | unchanged | Any field without a special name arrives as a row in the email and the dashboard. |

A sender display name can be set per submission with `from_name`, or once in the form's settings. The full list is in the [field reference](/docs/forms/reserved-fields).

## JavaScript Submissions

If your site posts with `fetch`, change the URL and keep the `Accept: application/json` header. Check how your code reads the reply. Formspree's error replies carry an `errors` list; WebfreeForm always answers with a `success` flag and a `message`.

Before:

```js
const res = await fetch("https://formspree.io/f/YOUR_FORM_ID", {
  method: "POST",
  headers: { Accept: "application/json" },
  body: new FormData(form),
});
if (!res.ok) {
  const data = await res.json(); // Formspree puts problems in data.errors
  status.textContent = "Sorry, something went wrong.";
}
```

After:

```js
const res = await fetch("https://api.webfreeform.com/submit", {
  method: "POST",
  headers: { Accept: "application/json" },
  body: new FormData(form),
});
const result = await res.json();
status.textContent = result.success ? "Thanks! Message sent." : result.message;
```

Make sure the `FormData` includes `access_key`, either from the hidden input or with `formData.append("access_key", "YOUR_ACCESS_KEY")`. If you used Formspree's React package, replace its hook with a submit handler like the one in the [React guide](/docs/frameworks/react). The [JavaScript guide](/docs/forms/javascript) lists every response.

## What Else Changes

- Spam protection. The honeypot and a content filter are on by default. Turnstile, hCaptcha and reCAPTCHA v3 work on every plan with your own keys: the site key goes in your page and the secret in the form's settings. See [Spam protection](/docs/features/spam-protection).
- Allowed domains. You can limit a form to up to 20 of your own domains in its settings. Posts from anywhere else get `403`.
- Files. Switch on **Accept file uploads** in the form's settings. We take up to 5 files and 10 MB per submission; if a form needs more, keep it on Formspree. See [File uploads](/docs/features/file-uploads).
- Limits. The Free plan includes 500 submissions a month. Past that, new posts get `429` until the 1st of the next month (UTC), and you get an email at 80% and 100%. Spam does not count. See [pricing](/pricing).
- History. Free keeps submissions for 30 days and spam for 7. Export to CSV from the dashboard to keep anything longer.
- Hosting. WebfreeForm is open source under AGPL-3.0, and you can [run your own copy](/self-host) on Cloudflare.

## Migration Checklist

1. Create a form and copy its access key.
2. Change the form `action` (or `fetch` URL) and add `access_key`.
3. Rename `_gotcha` to `botcheck`, and any older `_subject`, `_replyto` and `_next` fields; remove `_cc` and `_language`.
4. Make sure any `redirect` is a full URL on the same host as the form, or set one in the form's settings.
5. Confirm extra recipients under Linked emails and add them to the form.
6. If your JavaScript reads Formspree's reply (for example an `errors` list), switch it to `success` and `message`.
7. If you used reCAPTCHA on Formspree, set up your own keys and turn the captcha on in the form's settings.

## Test The Migration

Test from the live page, not a local copy, so allowed domains and redirects are checked as well.

1. Open the page in a private window and submit the form with a real email address and a full sentence.
2. Confirm you land on your thank-you page, or see your success message if the form uses JavaScript.
3. Check every recipient's inbox. The subject should be yours, not `_subject` sitting in the body, and replying should go to the visitor.
4. Open the dashboard and check the submission is in the Inbox tab with the fields you expect, and no stray underscore rows.
5. If a captcha is on, submit once without completing it and confirm the post is refused.
6. Search your code for `formspree.io` to catch a second form or a forgotten `fetch` call.

If the email lands in junk, see [Contact form emails going to spam](/docs/help/emails-in-spam). Stuck on an error? [FAQ and troubleshooting](/docs/help/faq) lists every message and what it means.

## How To Roll Back

Keep your Formspree form until the new one has handled real messages for a week or two. If something goes wrong, put back the Formspree `action` URL and the old underscore fields, remove `access_key`, and redeploy. In Git, that's a revert of the commit that made the switch. Purge your CDN cache afterwards so visitors get the restored form.

Nothing on Formspree changes while a page isn't posting to it, so rolling back costs you no data there.

## Frequently Asked Questions

### Can I Keep Using Formspree For Some Forms?

Yes. Each form posts to one service, so you can move your contact form and leave, say, an upload form on Formspree.

### Will My Formspree Submissions Come With Me?

No. Old submissions stay in your Formspree account. Moving the form only changes where new ones go.

### Does `_gotcha` Still Work After The Move?

No. WebfreeForm doesn't read it, so a bot that fills it in would get through and the value would show in your email. Rename it to `botcheck`.

### Why Do I See `_subject` In My Notification Email?

The field still has its Formspree name. Rename it to `subject` and the value becomes the subject line instead of a row in the message.

## Related

- [WebfreeForm vs Formspree](/compare/formspree), a dated side-by-side comparison.
- [Field reference](/docs/forms/reserved-fields)
- [Migrating from Web3Forms](/docs/reference/migrating-from-web3forms)
- [FAQ and troubleshooting](/docs/help/faq)
