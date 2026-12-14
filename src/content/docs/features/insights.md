---
title: See Where Your Form Submissions Come From
description: Track form submissions per day, by country and by source. WebfreeForm records UTM tags and the referring site with each submission and shows them in a per-form Insights chart.
section: Features
order: 8
navTitle: Insights And Sources
seoTitle: "Form Submission Insights And UTM Tracking | WebfreeForm Docs"
updated: 2026-12-13
---

To see where your form submissions come from, open a form's **Submissions** tab in the dashboard. The **Insights** card at the top charts submissions per day for the last 30 days and lists the top countries and the top sources, so you can tell which campaign or site sent people to your form. Each submission also records its own source: UTM tags from the visitor's landing page and the site that linked to you.

This page covers what the chart counts, how source tracking works with the client script and with plain HTML forms, and what is stored.

## What The Insights Card Shows

| Part | What it counts |
|---|---|
| Per day | Inbox submissions for each of the last 30 days, with spam stacked on top in grey. Hover over a day for its numbers, or choose **Show as table** to read them all. |
| Top countries | The five countries with the most inbox submissions, from the country Cloudflare reports for each visitor |
| Top sources | The five most common sources: the `utm_source` tag if there was one, otherwise the referring site's domain. Below the list, the number that came direct or from an unknown source. |

Days follow your browser's time zone, so "today" is your today. Archived submissions are still counted; deleted and expired ones are not. On a very busy form the counts cover the most recent 20,000 inbox submissions and 5,000 spam submissions, and the card says so.

Click the **Insights** heading to fold the card away. The dashboard remembers this in your browser. Everyone in the workspace, including members, can see the card.

## How Source Tracking Works

Six hidden fields carry the source of a submission:

| Field | Value |
|---|---|
| `_utm_source` | Where the visit came from, such as `google` or `newsletter` |
| `_utm_medium` | The kind of traffic, such as `cpc` or `email` |
| `_utm_campaign` | The campaign name |
| `_utm_term` | The paid search keyword |
| `_utm_content` | Which ad or link was clicked |
| `_referrer` | The page that linked to your site |

These are [reserved field names](/docs/forms/reserved-fields). We store them with the submission as its source, and they never appear as form fields in the dashboard, notification emails, exports or integrations.

### With The Client Script

If your page loads the [client script](/docs/features/file-uploads), it fills these fields for you:

```html
<script src="https://webfreeform.com/client/wff.js" async defer></script>
```

On the first page of a visit the script reads the `utm_` parameters from the address and the referring page, then keeps them in the browser's session storage for that tab. When the visitor sends any WebfreeForm form later in the same visit, it adds the hidden fields. So a visitor who lands on `/pricing?utm_source=newsletter` and sends your contact form three pages later is still counted as coming from the newsletter. The first page wins: a later page with different tags does not replace them.

The script only records a referrer from another site. Moving between your own pages is ignored. It sends the referrer's address without its query string or fragment.

If your form already has a field with one of these names, the script leaves it alone. To turn source tracking off, add `data-source="off"` to the script tag:

```html
<script src="https://webfreeform.com/client/wff.js" data-source="off" async defer></script>
```

### With A Plain HTML Form

Without the script, add the hidden fields yourself. Fill them from your own server, or from the address of the page:

```html
<form action="https://api.webfreeform.com/submit" method="POST">
  <input type="hidden" name="access_key" value="YOUR_ACCESS_KEY">
  <input type="hidden" name="_utm_source" value="spring-flyer">
  <input type="hidden" name="_utm_campaign" value="open-day">
  <input type="email" name="email" required>
  <textarea name="message"></textarea>
  <button type="submit">Send</button>
</form>
```

The same names work in JSON and multipart posts.

## What We Store

Each submission keeps one small source record:

- each UTM value, trimmed and cut to 100 characters, with control characters removed,
- the referrer as `https://site/path` (http and https only, up to 300 characters), and its domain.

Query strings are dropped from the referrer because they can carry search terms or email addresses. The source is deleted with its submission.

Open a submission to see its source under **Details**. A submission with no tags and no referrer shows "Direct or unknown". The source is also in the [JSON export](/docs/features/dashboard#exporting-to-csv-or-json) and in the `source` field of the [Submissions API](/docs/reference/submissions-api).

## Questions About Insights

### Why Do Most Of My Submissions Show As Direct?

Browsers and sites often hide the referrer, for example when someone follows a link from an email app or from a site with a strict referrer policy. Add UTM tags to the links you share, such as `?utm_source=newsletter&utm_campaign=march`, and those visits are counted by their tags instead.

### Does Source Tracking Use Cookies?

No. The client script uses session storage, which belongs to that browser tab and is cleared when the tab closes. Nothing is shared with other sites.

### Why Is A Country Missing?

Cloudflare reports the country from the visitor's IP address. Visitors on Tor, or whose country is unknown, are left out of the top countries list but still counted per day.

## Related

- [Form submissions dashboard](/docs/features/dashboard)
- [Field reference](/docs/forms/reserved-fields)
- [File uploads and the client script](/docs/features/file-uploads)
- [Submissions API](/docs/reference/submissions-api)
