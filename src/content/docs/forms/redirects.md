---
title: Redirect After Form Submit
description: Redirect after form submit to your own thank-you page. How the 303 works, the same-site rule for the redirect field, and what a good thank-you page has.
section: Building forms
order: 4
navTitle: Redirects And Thank-You Page
seoTitle: "Redirect After Form Submit To A Thank-You Page | WebfreeForm"
updated: 2026-12-13
---

To redirect after form submit, add a hidden redirect field with the full URL of your thank-you page, or save a redirect in the form's settings. When a form is submitted the classic way (no JavaScript), we accept the data and answer with a `303 See Other` redirect, and the browser follows it. This page explains how that destination is chosen, the same-site rule that protects the redirect field, and what makes a useful thank-you page.

## What Happens After The Form Posts

1. The visitor presses the submit button. The browser sends a POST to our endpoint.
2. We run our checks and queue the submission.
3. We answer with status 303 and a Location header pointing at the thank-you page.
4. The browser loads that page with a GET request.

A 303 tells the browser to fetch the new page with GET, whatever the original method was. If the visitor presses refresh on the thank-you page, the browser reloads that page and doesn't send the form again.

<figure class="wff-figure"><img src="/images/docs/forms/redirects/redirect-after-form-submit-303-flow-1600.webp" srcset="/images/docs/forms/redirects/redirect-after-form-submit-303-flow-800.webp 800w, /images/docs/forms/redirects/redirect-after-form-submit-303-flow-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="Redirect after form submit: the contact page posts, the server answers 303 See Other, the browser opens the thank-you page" width="1600" height="900" loading="lazy" decoding="async"><figcaption>A plain HTML post ends with a 303, so the thank-you page is loaded with GET and a refresh can't resend the form.</figcaption></figure>

The redirect only happens for successful plain HTML posts. Errors such as an invalid key are returned as JSON, and if the account has used its monthly allowance, the visitor sees a short HTML page from us explaining that the message was not sent.

## How The Destination Is Chosen

We check three options in order and use the first one that applies:

1. The redirect field, if it is an absolute http or https URL on the same site as the form (see below).
2. The form's saved redirect, which you set under **Redirect after submit** in the form's settings.
3. Our default thank-you page, which confirms the message was sent. When the browser says which page the visitor came from, it also links back there.

The order works like a short decision tree. A missing or off-site redirect field never stops the visitor: we move on to the next option.

<figure class="wff-figure"><img src="/images/docs/forms/redirects/redirect-destination-decision-1600.webp" srcset="/images/docs/forms/redirects/redirect-destination-decision-800.webp 800w, /images/docs/forms/redirects/redirect-destination-decision-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="Decision flow for the form redirect: a same-site redirect field first, then the saved redirect, then the default thank-you page" width="1600" height="900" loading="lazy" decoding="async"><figcaption>The three checks in order. The first one that applies decides where the visitor lands.</figcaption></figure>

## Using The `redirect` Field

```html
<form action="https://api.webfreeform.com/submit" method="POST">
  <input type="hidden" name="access_key" value="YOUR_ACCESS_KEY" />
  <input type="hidden" name="redirect" value="https://example.com/thanks" />
  <!-- your fields -->
</form>
```

Use a full URL including `https://`. A relative path such as `/thanks` is not accepted, because our server can't tell which site it belongs to.

The field is reserved, so it never appears in your email or dashboard. Each form on your site can carry its own value, which is handy when one form key serves several pages: the newsletter box can send people to one page and the quote form to another.

## The Same-Site Rule

The redirect URL must be on the same host as the page that submitted the form. We compare the host in the redirect URL, port included, with the host of the page that sent the form, as reported by the browser's Origin or Referer header.

| Form is on | redirect value | Result |
|---|---|---|
| `https://example.com/contact` | `https://example.com/thanks` | Redirects there. |
| `https://example.com/contact` | `https://example.com/thanks?from=contact` | Redirects there; query strings are fine. |
| `https://example.com/contact` | `http://example.com/thanks` | Redirects there: the host matches. Use https anyway. |
| `https://example.com/contact` | `https://www.example.com/thanks` | Ignored: `www.example.com` is a different host. |
| `https://example.com/contact` | `https://another-site.com/` | Ignored. |
| `https://example.com/contact` | `/thanks` | Ignored: not an absolute URL. |
| `https://example.com/contact` | `javascript:alert(1)` | Ignored: only http and https are allowed. |
| `http://localhost:3000/contact` | `http://localhost:4321/thanks` | Ignored: the port is different. |

When the redirect value is ignored we fall back to the form's saved redirect, then to our thank-you page. We don't show an error, because the visitor's message was accepted either way.

The rule exists because an open redirect on a trusted domain can be used to send people to phishing pages. If anyone could put any address in the field, a link to your form could bounce visitors through our domain to a fake login page. Limiting the field to the submitting site stops anyone using your form that way.

The form's saved redirect can point anywhere, including another domain, because only you can change it.

> Some privacy tools strip the Referer header, and a few old browsers omit Origin. If neither is sent, the redirect field can't be checked, so the form's saved redirect is used. Saving a redirect in the dashboard is the most reliable option.

## Saved Redirect Or Redirect Field?

| You want | Use |
|---|---|
| One thank-you page for the form, wherever it appears | The saved **Redirect after submit** setting |
| A different page per form or per page on the same site | The redirect field |
| A thank-you page on another domain | The saved setting; the field only allows your own site |
| The most reliable behaviour across privacy tools | The saved setting |

You can use both. A valid redirect field wins, and the saved setting catches every case where the field is missing or ignored.

## Testing Locally

When you test from `http://localhost:3000`, the same rule applies, port included: use `http://localhost:3000/thanks` as the redirect while developing, and switch to your real domain before you go live. To match the current site automatically, set the value from JavaScript:

```html
<input type="hidden" name="redirect" id="redirect-field" />
<script>
  document.getElementById("redirect-field").value = new URL("/thanks", location.origin).href;
</script>
```

The script runs on whichever host serves the page, so the same template works on localhost, a preview deployment and production. Without JavaScript the field is empty and the saved redirect applies.

## JavaScript Submissions

If you submit with fetch and ask for JSON, there is no redirect. Show a message on the page or navigate yourself:

```js
if (result.success) window.location.href = "/thanks";
```

Navigating from your own script has no same-site rule, because the browser is following your code, not our answer. See [JavaScript form submit](/docs/forms/javascript) for the full example.

## Building A Thank-You Page After Form Submission

Your thank-you page is a normal page on your site. A good one does a few small jobs:

- Confirms the message arrived. Say it plainly in the heading, for example "Thanks, we've got your message".
- Sets expectations. Tell people when and how you'll reply, and from which address, so they can look out for it.
- Offers a next step. Link to your home page, your pricing, a help article or your newsletter.
- Stays out of search results. Add `<meta name="robots" content="noindex">` so nobody lands on it from a search.
- Works as an analytics goal. A visit to the thank-you page is a clean conversion event, because it only happens after a successful submission.

A minimal example:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Thanks for your message</title>
  </head>
  <body>
    <main>
      <h1>Thanks, we've got your message</h1>
      <p>We reply within two working days from hello@example.com.</p>
      <p><a href="/">Back to the home page</a></p>
    </main>
  </body>
</html>
```

Adjust the reply promise to what you can actually keep.

You can pass a little context through the query string, such as `?from=quote`, and read it on the thank-you page to change the wording. Don't put personal data in the URL: it ends up in browser history and server logs.

## Redirect FAQ

### Why Is My Redirect Ignored?

Usually the URL is relative, uses a different host (often www versus no www), or the browser sent neither Origin nor Referer. Save the redirect in the form's settings to rule all three out. The [FAQ](/docs/help/faq#my-redirect-is-ignored) has more checks.

### Can I Redirect To Another Domain?

Yes, with the saved **Redirect after submit** setting. The redirect field only accepts URLs on the site that sent the form.

### Can I Show The Visitor's Name On The Thank-You Page?

Not from our redirect: we don't add form data to the URL. Submit with JavaScript instead and show a personal message on the same page.

## Related

- [Hidden form fields reference](/docs/forms/reserved-fields#redirect) for every special field.
- [HTML contact form](/docs/forms/html-forms) for a complete form to pair with your thank-you page.
- Framework guides with a thank-you page: [Astro](/docs/frameworks/astro), [Hugo](/docs/frameworks/hugo), [Jekyll](/docs/frameworks/jekyll), [Eleventy](/docs/frameworks/eleventy).
