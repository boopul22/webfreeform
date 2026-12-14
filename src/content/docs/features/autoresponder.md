---
title: Form Autoresponder Emails
description: Send a short confirmation email to the person who filled in your form. How the WebfreeForm form autoresponder works, what it sends and the limits that stop abuse.
section: Features
order: 7
navTitle: Autoresponder
seoTitle: "Form Autoresponder: Confirmation Emails | WebfreeForm"
updated: 2026-12-14
---

A form autoresponder sends the person who filled in your form a short confirmation email, such as "Thanks, we got your message and will reply within two working days." With WebfreeForm you write the subject and message, and we send it to the address in the form's `email` field once the submission has passed every spam check.

This is the only email we send to an address nobody has verified. Anyone can type any address into a form, so the autoresponder has firm limits, and every message lets the person who got it block further ones.

## Turning On The Form Autoresponder

1. Add a captcha to the form: open **Settings**, then **Spam protection**, and set up [Cloudflare Turnstile](/docs/features/turnstile), hCaptcha or reCAPTCHA. The autoresponder can't be switched on without one.
2. In **Settings**, open **Autoresponder**.
3. Write a **Subject** and a **Message**.
4. Optionally set a **From name**, a **Reply-to address** and a **Daily limit**.
5. Switch on **Send an autoresponse** and choose **Save**.

Your form needs an input named `email`:

```html
<label for="c-email">Email</label>
<input id="c-email" type="email" name="email" autocomplete="email" required />
```

Submissions without a valid address in that field are stored and emailed to you as usual. They just don't get an autoresponse.

## What The Autoresponse Contains

| Part | Value |
|---|---|
| From | Your **From name**, else the form's notification **From name**, else "WebfreeForm", with our sending address. |
| To | The submission's `email` field. Nothing else. |
| Reply-To | Your **Reply-to address**, which must be one of your verified linked emails. Without one, the email has no Reply-To. |
| Subject | Your subject, up to 150 characters. |
| Body | Your message, up to 1,000 characters. Without one, a short default thank-you. |
| Footer | Why they got it, with the form's name and website, and a "Not you? Block these emails" link. |

The subject and message are plain text. Links, web addresses and HTML are refused when you save, and the email has no images. Values from the submission can't be added either, so a visitor can't make your form write their words into an email sent to someone else. The same rules leave out a logo, a copy of the submitted fields and any way to remove the footer.

## Limits That Stop Abuse

A bot could type a stranger's address into your form to make us email them. These rules make that pointless:

- A captcha must be on the form.
- Spam is never answered. Nor is a submission caught by the honeypot, the content filter, allowed domains or the per-IP limit.
- One address gets at most one autoresponse a day from the same form, and at most 3 a day from all forms on WebfreeForm.
- Each form sends at most 100 autoresponses in 24 hours on Free, 500 on Pro and 1,000 on Agency. Set a lower **Daily limit** if you like.
- No autoresponse goes to an address that has blocked them, bounced, complained, or unsubscribed from your notifications. Addresses such as `postmaster@` or `no-reply@`, and known throwaway email domains, are skipped too.

Each autoresponse counts as one sent email in your usage, like a notification. It doesn't count as a submission.

## The Block Link

Every autoresponse ends with "Not you? Block these emails". The link opens a page that asks the person to confirm. When they do:

- their address never gets an autoresponse from any form on WebfreeForm again,
- we switch the autoresponder off for your form, and
- we email you to say so.

Someone using the block link usually means a bot or a stranger typed their address into your form. Check that the captcha is working, then switch the autoresponder back on. Mail apps that show an unsubscribe button use the same link.

If you block one of your own linked emails while testing, we still switch the autoresponder off, but we don't block the address, so your notifications keep arriving.

## Autoresponder Questions

### Why Didn't My Test Submission Get An Autoresponse?

Check that the form has a captcha and that the submission isn't in the Spam tab. If you've sent several tests from the same address, you've hit the limit of one a day per form. Use a different address or wait 24 hours.

### Can The Autoresponse Include A Copy Of The Submission?

No. A copy would let anyone send any text to any address through your form, so the autoresponse only ever carries your own message.

### Can I Use My Own Email Address As The Sender?

The sending address is always ours, which keeps the email signed and trusted by mail providers. Set the **From name** to your business name and the **Reply-to address** to one of your verified linked emails, and replies come straight to you.

## Related

- [Email notifications](/docs/features/email-notifications)
- [Spam protection](/docs/features/spam-protection)
- [Field reference](/docs/forms/reserved-fields)
