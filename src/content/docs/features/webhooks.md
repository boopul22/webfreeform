---
title: Form Webhooks And Integrations
description: Send each form submission to your own URL as signed JSON, or to Slack, Discord and Google Sheets. Payload, signature check, retries and the delivery log.
section: Features
order: 6
navTitle: Webhooks And Integrations
seoTitle: "Form Webhooks And Integrations | WebfreeForm"
updated: 2026-12-14
---

A form webhook sends each new submission to a URL you choose, as an HTTP `POST` with the submission in a JSON body. WebfreeForm sends webhooks, and it can also post submissions to Slack, Discord and Google Sheets. Telegram is coming soon. You set all of them up in the form's **Integrations** tab in the dashboard. Every integration is on every plan, Free included, with up to 5 per form.

<figure class="wff-figure"><img src="/images/docs/features/webhooks/form-webhook-post-json-flow-1600.webp" srcset="/images/docs/features/webhooks/form-webhook-post-json-flow-800.webp 800w, /images/docs/features/webhooks/form-webhook-post-json-flow-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="Form webhook flow: a form submission is posted as JSON to your endpoint, which passes it to a spreadsheet or chat channel" width="1600" height="900" loading="lazy" decoding="async"><figcaption>A webhook posts each submission to one URL. What happens next is up to the code or service behind it.</figcaption></figure>

## Which Submissions Are Sent

Only clean submissions. Anything the spam filter, honeypot or captcha catches stays in the Spam tab and goes to no integration. Each clean submission produces at most one delivery per integration, so a form with a webhook and a Slack channel makes two requests.

Integrations run after the submission is stored, in the background. A slow or broken receiver never slows down the visitor who sent the form.

## Add A Webhook

1. Open the form in the dashboard and go to **Integrations**.
2. Next to **Webhook**, choose **Add** and paste your URL. You can give it a name, such as "CRM intake".
3. Copy the signing secret on the next screen. We show it once. If you lose it, choose **New signing secret** from the webhook's menu.
4. Choose **Send test** from the same menu to send a sample submission.

The URL must use `https` on port 443 and a public hostname. We refuse IP addresses, `localhost`, internal names and our own hostnames. We also look the hostname up when you save it and again before each request, and we refuse it if it points to a private or reserved address.

## The Webhook Payload

Each request is a `POST` with `Content-Type: application/json`:

```json
{
  "form_id": "frm_01J...",
  "submission_id": "sub_01J...",
  "submitted_at": "2026-12-13T10:30:00.000Z",
  "fields": { "name": "Ada", "email": "ada@example.com", "message": "Hello!" },
  "attachments": [
    {
      "id": "upl_01J...",
      "filename": "brief.pdf",
      "field_name": "attachment",
      "size": 48213,
      "content_type": "application/pdf",
      "url": "https://api.webfreeform.com/files/..."
    }
  ]
}
```

`fields` holds what the visitor sent, without reserved fields such as `access_key`, `botcheck` or captcha tokens. `attachments` is empty unless the form accepts [file uploads](/docs/features/file-uploads); each `url` is a signed download link that expires. A test from the dashboard has `"submission_id": "sub_test"` and `"test": true`.

Every request carries these headers:

| Header | Value |
|---|---|
| `User-Agent` | `WebfreeForm-Webhook/1` |
| `X-WebfreeForm-Signature` | `t=<unix seconds>,v1=<hex HMAC-SHA256>` |
| `X-WebfreeForm-Delivery` | The delivery id (`dlv_...`), the same on every retry |

We never send cookies, `Authorization` headers or any header you choose.

## Check The Signature

The signature is an HMAC-SHA256 of the timestamp, a dot and the raw request body, keyed with your signing secret. Compute it yourself and compare. Reject requests older than 5 minutes so a captured request can't be replayed later.

```js
import crypto from "node:crypto";

// rawBody: the exact bytes you received, before any JSON parsing.
export function verify(rawBody, header, secret) {
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ?? "");
  if (!match) return false;
  const [, t, sig] = match;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}
```

Use the raw body. If your framework parses the JSON first and you serialise it again, the bytes can change and the check fails.

## Retries And The Delivery Log

Answer with any `2xx` status within 10 seconds and the delivery counts as sent. Anything else counts as a failure: a `3xx` (we never follow redirects), a `4xx` or `5xx`, a timeout or a connection error. We read at most 16 KB of your answer and keep only the status code and the first 256 characters.

A failed delivery is tried again after 1 minute, 5 minutes, 30 minutes, 2 hours and 12 hours. After that it is marked failed. If your receiver sends `Retry-After`, we wait at least that long. A `410 Gone` answer stops the retries at once.

Retries mean the same submission can arrive twice, for example when your server stored it but answered too slowly. Use `submission_id` or the `X-WebfreeForm-Delivery` header to ignore one you already handled.

After 50 failed attempts in a row we switch the integration off and email you. New submissions are still stored and emailed as usual. Fix the receiver, then switch the integration back on in the Integrations tab.

The **Delivery log** at the bottom of the Integrations tab lists every attempt from the last 90 days: status, host, HTTP code, time taken and any error. You can filter it by integration. It never shows full URLs, because Slack, Discord and many webhook URLs contain a secret.

Each form can make about 60 deliveries a minute in total. Past that, deliveries wait a minute and carry on.

## The Per-Submission `webhook` Field

Some form services let the form itself name a webhook URL in a field called `webhook`. WebfreeForm supports this only as a way to choose between webhooks you have already registered:

1. Turn on **Allow the `webhook` field** in the form's Settings.
2. Register each URL as a webhook in the Integrations tab. A webhook you switch off still counts, so you can keep some URLs only for forms that ask for them.
3. Put the exact URL in the form:

```html
<input type="hidden" name="webhook" value="https://example.com/hooks/careers">
```

If the value is not an exact match for one of the form's registered webhooks, it is ignored and the submission goes through as normal. We never send a request to a URL taken from a submission, because that would let anyone use our servers to post data to any address.

## Other Integrations

- [Slack](/docs/integrations/slack): post each submission to a channel.
- [Discord](/docs/integrations/discord): post each submission to a channel.
- [Google Sheets](/docs/integrations/google-sheets): add a row per submission.
- [Telegram](/docs/integrations/telegram): send each submission to a chat, group or channel. <span class="coming-soon">Coming soon</span>
- [Zapier, Make, n8n and Pipedream](/docs/integrations/automation-tools): connect hundreds of other apps through the webhook.

## Questions About Form Webhooks

### Is A Webhook The Same As An API?

No. With an API, your code asks for data when it wants it. With a webhook, we push each submission to your code as soon as it arrives.

### Will Spam Be Sent To My Webhook?

No. Submissions in the Spam tab are never delivered, and moving one back to the Inbox later does not send it.

### Can I Send To A Local Server While Developing?

Not directly, because the URL must be public. Use a tunnel that gives your local server a public `https` address, or use a request inspector to look at the payload first.

### Why Did My Webhook Get A Redirect Error?

We don't follow redirects, so a URL that answers `301` or `302` fails. Paste the final URL instead, often the same address with or without `www` or a trailing slash.

## Related

- [Email notifications](/docs/features/email-notifications)
- [File uploads](/docs/features/file-uploads)
- [Field reference](/docs/forms/reserved-fields)
- [Form submissions dashboard](/docs/features/dashboard)
