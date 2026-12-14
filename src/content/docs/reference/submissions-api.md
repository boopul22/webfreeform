---
title: "Submissions REST API: Read And Create Submissions"
description: "Submissions REST API reference: API keys, scopes, listing forms and submissions, creating submissions from your server, attachments, rate limits and errors."
section: Reference
order: 1
navTitle: Submissions API (v1)
seoTitle: "Submissions REST API Reference (v1) | WebfreeForm"
updated: 2026-12-14
---

The WebfreeForm Submissions REST API lets your own server read the submissions your forms receive and send new ones, using a secret API key. It lives under `https://api.webfreeform.com/v1` and has four endpoints: list forms, list submissions, get one submission and create a submission. The field names follow the Web3Forms v1 API, so most clients written for it only need a new base URL and key. It is included on every plan, Free too.

Use it for server-to-server work: syncing submissions into a CRM, a nightly export, or posting a form that your backend collects. For forms in a web page, keep using [`POST /submit`](/docs/reference/submit-api) with the public access key.

## API Keys

Create keys in the dashboard under **Account → API keys**. Each key has a name, a set of permissions, the forms it can use and an optional expiry date. The full key is shown once, when you create it, so copy it straight into your server's secrets. We store only a keyed hash, so nobody can show it to you again, us included. If you lose a key, revoke it and make a new one.

Keys look like `wff_live_` followed by 49 letters and digits. The last six characters are a checksum, which lets secret scanners spot a real key in code.

| Permission | What it allows |
|---|---|
| Read submissions | `GET /v1/submissions` and `GET /v1/submissions/{id}`. Every key has it. |
| Read forms | `GET /v1/forms` |
| Create submissions | `POST /v1/submissions` |

Permissions and the list of forms can't be changed after a key is created. You can have up to 3 active keys on Free, or 10 on Pro and Agency. Revoking a key takes effect within a minute.

### Sending The Key

Send the key in the `Authorization` header and nowhere else:

```bash
curl https://api.webfreeform.com/v1/forms \
  -H "Authorization: Bearer wff_live_YOUR_KEY"
```

A key that appears anywhere in a URL query string is revoked at once and the request gets `401`. Web addresses end up in server logs, browser history and analytics, so a key that has been in one is no longer secret. Cookies are never read on `/v1`.

The API answers cross-origin requests (`Access-Control-Allow-Origin: *`, without credentials), but don't call it from a browser. Anyone who opens the page can read a key placed in its JavaScript, and with it every submission the key can see.

## Requests And Responses

- Base URL: `https://api.webfreeform.com/v1`
- Responses are JSON and are never cached (`Cache-Control: no-store`).
- Times are ISO 8601 in UTC, for example `2026-12-13T09:30:00.000Z`.
- Request bodies are JSON with `Content-Type: application/json`, up to about 14 MB (most of that is for attachments).
- An OpenAPI 3.1 description of these endpoints is at `https://api.webfreeform.com/v1/openapi.json`, with no key needed.

## List Forms

`GET /v1/forms` needs the **Read forms** permission. It returns the forms the key can use, newest first. A key limited to some forms only sees those.

```json
{
  "data": [
    {
      "form_id": "frm_01JF8Q2Z6Y3V4W5X6Y7Z8A9B0C",
      "form_name": "Contact",
      "created_at": "2026-12-01T10:00:00.000Z",
      "total_count": 128
    }
  ]
}
```

`total_count` counts submissions in the inbox; spam is not included.

## List Submissions

`GET /v1/submissions` returns inbox submissions, newest first. Spam and submissions past their retention date are left out.

| Query parameter | Default | Notes |
|---|---|---|
| `form_id` | all forms the key can use | Must be one of your forms, or you get `404`. |
| `limit` | 50 | A whole number from 1 to 100. |
| `cursor` | none | The `next_cursor` from the previous page. |

```bash
curl "https://api.webfreeform.com/v1/submissions?form_id=frm_01JF8Q2Z6Y3V4W5X6Y7Z8A9B0C&limit=2" \
  -H "Authorization: Bearer wff_live_YOUR_KEY"
```

```json
{
  "data": [
    {
      "id": "sub_01JFA1B2C3D4E5F6G7H8J9K0M1",
      "form_id": "frm_01JF8Q2Z6Y3V4W5X6Y7Z8A9B0C",
      "submitted_at": "2026-12-13T09:30:00.000Z",
      "ip_address": null,
      "user_agent": "Mozilla/5.0 (...)",
      "site_url": "https://example.com/contact",
      "fields": { "name": "Ada", "email": "ada@example.com", "message": "Hello" },
      "attachments": [],
      "starred": false,
      "archived": false,
      "lead_status": "contacted",
      "source": { "utm_source": "newsletter", "utm_campaign": "spring-offer", "referrer": "https://news.example.org/issue-12", "referrer_host": "news.example.org" }
    }
  ],
  "has_more": true,
  "next_cursor": "sub_01JFA1B2C3D4E5F6G7H8J9K0M1"
}
```

Keep calling with `cursor` set to `next_cursor` until `has_more` is `false`. The cursor is just the last submission ID, so it never expires.

Field values are always strings. `ip_address` is `null` unless the form had **Show visitor IP** turned on when the submission arrived; by default we keep only a keyed hash of the address.

The last four fields come from the [dashboard inbox](/docs/features/dashboard#reading-submissions-in-the-inbox) and are read-only here:

| Field | Value |
|---|---|
| `starred` | `true` if someone starred the submission in the dashboard. |
| `archived` | `true` if it was archived. Archived submissions are still listed. |
| `lead_status` | `new`, `contacted`, `qualified`, `won`, `lost`, or `null` when no status is set. |
| `source` | Where the visitor came from, or `null` when we don't know. It can hold `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `referrer` (origin and path only) and `referrer_host`. Keys with no value are left out. See [source fields](/docs/forms/reserved-fields#source-fields-for-utm-tags-and-the-referrer). |

## Get One Submission

`GET /v1/submissions/{id}` returns `{ "data": { ... } }` with the same object as the list. It also finds submissions in the spam folder. An ID that doesn't exist, belongs to another account or is on a form the key can't use gets `404`.

### Attachments

When a submission has files, each one is listed with a download link:

```json
"attachments": [
  {
    "id": "upl_01JFA1B2C3D4E5F6G7H8J9K0M2",
    "filename": "brief.pdf",
    "size": 482113,
    "content_type": "application/pdf",
    "url": "https://api.webfreeform.com/files/..."
  }
]
```

The `url` is signed and works for one hour. Fetch the submission again to get a fresh link; don't store links. `content_type` is the type we detected from the file itself, not the one the sender claimed.

## Create A Submission

`POST /v1/submissions` needs the **Create submissions** permission. It goes through the same pipeline as a form post: the same field rules, the form's spam level and content filter, your monthly limit, the per-IP daily cap, email notifications and integrations. Captcha and allowed domains are skipped, because the request comes from your server with a secret key.

```bash
curl -X POST https://api.webfreeform.com/v1/submissions \
  -H "Authorization: Bearer wff_live_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "form_id": "frm_01JF8Q2Z6Y3V4W5X6Y7Z8A9B0C",
    "fields": { "name": "Ada", "email": "ada@example.com", "message": "Hello" },
    "subject": "New lead from the shop",
    "metadata": { "ip": "203.0.113.7", "user_agent": "Mozilla/5.0 (...)", "site_url": "https://shop.example.com/checkout" }
  }'
```

A `201` means the submission is queued, exactly like a `200` from `/submit`:

```json
{ "data": { "id": "sub_01JFA1B2C3D4E5F6G7H8J9K0M3", "form_id": "frm_01JF8Q2Z6Y3V4W5X6Y7Z8A9B0C", "submitted_at": "2026-12-13T09:31:00.000Z" } }
```

| Body field | Required | Notes |
|---|---|---|
| `form_id` | Yes | A form the key can use. Paused forms answer `403`. |
| `fields` | Yes | An object with 1 to 100 fields. Values can be text, numbers, booleans or arrays of those (joined with `, `). `null` is skipped. Reserved names such as `access_key` and `botcheck` are dropped. |
| `subject` | No | One line, up to 200 characters. Falls back to the form's default subject. |
| `from_name` | No | Sender name in the notification, up to 80 characters. |
| `replyto` | No | Reply-To address. If it's missing, the `email` field is used. |
| `cc` | No | A string or a list. Works like `ccemail`: only when the form allows it, and only for your own verified addresses. |
| `metadata.ip` | No | The visitor's IP. Used for the per-IP daily cap, and stored only if the form shows visitor IPs. |
| `metadata.user_agent`, `metadata.site_url` | No | Shown with the submission. |
| `attachments` | No | See below. |
| `bcc`, `preheader` | No | Accepted and ignored. |

Send `metadata.ip` when you relay submissions for many visitors. Without it, every submission counts against your server's IP, and past 50 a day on one form they go to the spam folder.

Spam is accepted with a `201` and stored in the spam folder, as with form posts, so a filter decision never looks like an error.

### Sending Files

Add `attachments` as a list of objects with `filename`, `content` (base64) and, optionally, `content_type` and `field_name`. The form must have **File uploads** turned on, otherwise the request gets `400` so files are never dropped silently. The limits and blocked file types are the same as for form posts: up to 5 files and 10 MB in total per submission. See [File uploads](/docs/features/file-uploads).

## Rate Limits

| Limit | Value | Response |
|---|---|---|
| Per key, per hour | 1,000 requests | `429` with `Retry-After` set to the seconds left in the hour |
| Per key, burst | 50 requests in 10 seconds | `429` with `Retry-After: 10` |
| Monthly submissions (create only) | Your plan's limit | `429` with `Retry-After` set to the start of next month (UTC) |

Every successful response carries `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` (seconds until the hourly count resets). Counts are kept close to real time but can drift a little under heavy parallel use.

## Errors

Every error has the same shape, with a message you can show to a person:

```json
{ "error": { "code": "not_found", "message": "Submission not found." } }
```

| Status | `code` | When |
|---|---|---|
| 400, 413, 415 | `bad_request` | Invalid JSON, a missing or wrong field, too many fields, a body that's too large, or a file the form can't take. |
| 401 | `unauthorized` | No key, an unknown, revoked or expired key, or a key sent in the URL. |
| 403 | `forbidden` | The key lacks the permission for this endpoint. |
| 403 | `submission_rejected` | The form is paused or blocked. |
| 404 | `not_found` | Unknown path, or a form or submission the key can't see. We never answer `403` for another account's data. |
| 429 | `rate_limit_exceeded` | Hourly or burst limit reached. |
| 429 | `submission_rejected` | The account has reached its monthly submission limit. |
| 500 | `server_error` | Something went wrong on our side. Retry with backoff. |

## Coming From Web3Forms

The endpoints, field names and error codes match the Web3Forms v1 API. The differences:

- Keys start with `wff_live_` and come from **Account → API keys**. Permissions are `Read submissions` (always on), `Read forms` and `Create submissions`, and a key can be limited to some forms.
- `GET /v1/forms` needs the **Read forms** permission.
- The list endpoint returns the inbox only. Fetch a spam submission by its ID.
- `cc` only reaches your own verified addresses, so a form never emails someone who hasn't opted in. `bcc` is ignored.
- Attachments follow our upload limits (5 files, 10 MB in total) and need **File uploads** on the form.
- `ip_address` is `null` unless the form shows visitor IPs.

## Related

- [Form submission API: POST /submit](/docs/reference/submit-api)
- [Migrating from Web3Forms](/docs/reference/migrating-from-web3forms)
- [File uploads](/docs/features/file-uploads)
- [MCP server](/docs/reference/mcp-server), to use the same keys from Claude, Cursor or VS Code
- [Webhooks](/docs/features/webhooks), if you'd rather have submissions pushed to you
