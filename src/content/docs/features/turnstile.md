---
title: Cloudflare Turnstile Form Setup
description: Add Cloudflare Turnstile to an HTML form in four steps, or use hCaptcha or reCAPTCHA v3 with your own keys. Widget code, secret keys, testing and fixes.
section: Features
order: 2
navTitle: Cloudflare Turnstile
seoTitle: "Cloudflare Turnstile Form Setup And hCaptcha | WebfreeForm"
updated: 2026-12-13
---

A Cloudflare Turnstile form asks most visitors to do nothing at all: the widget runs a few checks in the browser and adds a token to your form, and WebfreeForm checks that token with Cloudflare before accepting the submission. This guide sets it up step by step, then covers hCaptcha and Google reCAPTCHA v3, which work the same way. All three work on every plan, including Free, and you don't need a backend of your own.

## How Captcha Verification Works

Every captcha provider here follows the same pattern:

1. Your page loads the provider's script with your public **site key**.
2. The widget checks the visitor and puts a one-time token into a hidden field in your form.
3. The form posts to WebfreeForm with that token alongside the other fields.
4. We send the token, your **secret key** and the visitor's IP address to the provider's verification endpoint.
5. If the provider says the token is valid, the submission carries on to the content filter and your inbox. If not, it is rejected with `400`.

The site key is public and safe to put in HTML. The secret key proves to the provider that the check comes from you, so it only ever goes into WebfreeForm's settings.

<figure class="wff-figure"><img src="/images/docs/features/turnstile/turnstile-token-verification-flow-1600.webp" srcset="/images/docs/features/turnstile/turnstile-token-verification-flow-800.webp 800w, /images/docs/features/turnstile/turnstile-token-verification-flow-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="Turnstile captcha token flow: the browser widget sends a token, the form backend verifies it with the provider, then accepts" width="1600" height="900" loading="lazy" decoding="async"><figcaption>The widget's token travels with the form. WebfreeForm checks it with the provider before storing anything.</figcaption></figure>

## What You Need

- A Cloudflare account (the free plan is enough) to create a Turnstile widget.
- A form that already posts to WebfreeForm. If you don't have one yet, start with the [quick start](/docs/getting-started/quickstart).

## Step 1: Create A Turnstile Widget In Cloudflare

1. In the Cloudflare dashboard, open **Turnstile** and add a widget.
2. Add the hostnames your form runs on, for example `example.com`. Add `localhost` too if you test locally.
3. Pick the **Managed** mode unless you have a reason to choose another.
4. Copy the **site key** and the **secret key**.

## Step 2: Add The Widget To Your Form

Put the widget `div` inside the `<form>` and load Cloudflare's script once on the page:

```html
<form action="https://api.webfreeform.com/submit" method="POST">
  <input type="hidden" name="access_key" value="YOUR_ACCESS_KEY" />

  <label for="email">Email</label>
  <input id="email" type="email" name="email" required />

  <label for="message">Message</label>
  <textarea id="message" name="message" required></textarea>

  <div class="cf-turnstile" data-sitekey="YOUR_TURNSTILE_SITE_KEY"></div>

  <button type="submit">Send</button>
</form>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
```

When the widget finishes, it adds a hidden input named `cf-turnstile-response` to the form. You don't need to create that field yourself. The name is reserved, so the token never appears in your email or dashboard.

## Step 3: Turn Turnstile On For The Form

1. Open the form in the WebfreeForm dashboard and go to **Settings**, then **Spam protection**.
2. Under **Captcha**, choose **Cloudflare Turnstile**.
3. Paste the secret key into **Secret key** and save.

The setting takes effect straight away. You can't save a captcha provider without a secret key, so a form is never left half set up.

## Step 4: Test The Turnstile Captcha

Submit the form from your site. It should arrive as usual. Then test a failure: remove the widget `div` temporarily and submit again. You should get:

```json
{ "success": false, "message": "Captcha verification failed. Please complete the captcha and try again." }
```

with status `400`. Put the widget back afterwards.

For automated tests, Cloudflare publishes test keys. The site key `1x00000000000000000000AA` with the secret `1x0000000000000000000000000000000AA` always passes. Use them on a separate test form, never on your live one.

## How Your Secret Key Is Stored

The secret is encrypted with AES-256-GCM before it is saved, and the dashboard never shows it again. Once saved, the field reads "A secret is saved (hidden)". To change it, type a new one and save. **Remove saved secret** deletes it, and choosing **None** as the provider removes it too.

When you duplicate a form, the copy keeps the encrypted secret, so its captcha works without pasting the key again. If a stored secret ever can't be decrypted, submissions fail with "Captcha is enabled for this form but not set up correctly" rather than letting everything through unchecked. Paste the secret again to fix it.

## Using hCaptcha Instead

hCaptcha is set up the same way with different names.

1. Sign in to your hCaptcha account and add a site. Add your domain to the site's hostnames.
2. Copy the site key from the site, and your secret key from your account settings.
3. Add the widget inside your form:

```html
<div class="h-captcha" data-sitekey="YOUR_HCAPTCHA_SITE_KEY"></div>
<script src="https://js.hcaptcha.com/1/api.js" async defer></script>
```

4. In **Spam protection**, choose **hCaptcha**, paste the secret key and save.

The widget adds `h-captcha-response` to the form, along with a `g-recaptcha-response` copy. Both are reserved field names, so neither appears in your email. hCaptcha's documentation lists test keys you can use on a separate test form, the same way as Turnstile's.

## Using Google reCAPTCHA v3

reCAPTCHA v3 never shows a checkbox. It gives each visitor a score from 0.0 (very likely a bot) to 1.0 (very likely a person), and you decide where to draw the line.

1. In Google's reCAPTCHA admin console, register a site, choose the score-based type (v3) and add your domains.
2. Copy the site key and secret key.
3. Request a token when the visitor submits and put it in a field named `g-recaptcha-response` (`recaptcha_response` works too). The full form is in the [reCAPTCHA v3 example](/docs/features/spam-protection#recaptcha-v3-example) on the spam protection page.
4. In **Spam protection**, choose **Google reCAPTCHA v3**, paste the secret key and pick a **Minimum score**.

The minimum score can be set from 0.1 to 0.9 and starts at 0.5. A submission whose score is below it is rejected with the same `400` message as an invalid token. Higher is stricter. If real visitors report failed submissions, lower it a step at a time; if spam still gets through, raise it.

Request the token on submit, not on page load. Tokens expire after about two minutes, so a token fetched when the page opened is often stale by the time a visitor has typed a long message.

## Submitting With JavaScript

If you send the form with `fetch`, `new FormData(form)` already includes the token. A token works only once, so reset the widget after every attempt:

```html
<script>
  const form = document.querySelector("form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const res = await fetch(form.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new FormData(form),
      });
      const result = await res.json();
      alert(result.success ? "Thanks, your message was sent." : result.message);
      if (result.success) form.reset();
    } catch {
      alert("Network error. Please try again.");
    } finally {
      if (window.turnstile) turnstile.reset();
    }
  });
</script>
```

When you build the request body yourself as JSON, copy the token in under the same name: `"cf-turnstile-response": form.querySelector('[name="cf-turnstile-response"]').value`. For hCaptcha the reset call is `hcaptcha.reset()`.

## What Visitors See

- Most visitors see a small widget that completes on its own in a second or two.
- If Cloudflare is unsure, the visitor is asked to tick a box.
- If the token is missing or invalid, the submission is rejected with the `400` message above. A plain HTML post shows that JSON in the browser, so on important forms submit with JavaScript and show `result.message` on the page.
- If the provider can't be reached within three seconds, or answers with a server error, we accept the submission and mark it as unverified rather than lose it. The content filter still checks it.

## Which Captcha To Choose

All three are checked the same way, so the choice comes down to what your visitors see and whose script you want on the page.

| Provider | What visitors see | Good fit |
|---|---|---|
| Cloudflare Turnstile | Usually a widget that completes itself | Most sites; you may already use Cloudflare |
| hCaptcha | A checkbox, sometimes an image challenge | Sites that want a non-Google, non-Cloudflare option |
| reCAPTCHA v3 | Nothing; scoring runs in the background | Sites already using Google's tools, or that want no widget at all |

If you have no captcha yet and spam is light, the [honeypot field and content filter](/docs/features/spam-protection) may be all you need.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Every submission fails with "Captcha verification failed" | The widget is outside the `<form>` element, or the site key and secret come from different widgets or providers. |
| "Captcha is enabled for this form but not set up correctly" | The stored secret can't be used. Paste the secret key again in **Spam protection**. |
| The widget shows an error instead of loading | The page's hostname is not in the widget's hostname list with the provider. |
| The second submission fails | The token was already used. Reset the widget after each attempt. |
| Captcha fails only on one site | The captcha was solved on a site that isn't one of the form's allowed domains. Each token is checked against where it was solved, so a token from another site can't be reused on your form. Add that site to **Allowed domains**. |
| reCAPTCHA v3 rejects real visitors | The minimum score is too high, or the token was requested on page load and expired. |

## Related

- [Form spam protection](/docs/features/spam-protection) for the honeypot, allowed domains and rate limits.
- [Field reference](/docs/forms/reserved-fields#captcha-tokens) for every captcha token name.
- [HTML form to email](/docs/frameworks/plain-js), the plain-HTML walk-through this page builds on.
- [FAQ and troubleshooting](/docs/help/faq).
