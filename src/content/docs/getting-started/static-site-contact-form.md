---
title: Static Site Contact Form
description: Add a static site contact form without a server. Why static hosts can't send email, the options compared, and setup for GitHub Pages, Netlify and Vercel.
section: Getting started
order: 2
navTitle: Static Site Contact Form
seoTitle: "Static Site Contact Form Without A Server | WebfreeForm"
updated: 2026-12-13
---

A static site contact form needs somewhere to send its data, because a static site has no code running on the server when a visitor presses **Send**. The site is a folder of HTML, CSS and JavaScript files, served as they are by GitHub Pages, Cloudflare Pages, Netlify, Vercel, an S3 bucket or any web server. This page explains why that setup can't send email on its own, compares the ways round it, and then shows the option these docs are about.

## Why A Static Site Can't Send Email Itself

Sending an email takes two things a static site doesn't have.

The first is code that runs on a server. A static host answers each request by handing back a file. When a browser posts a form to a static host, there is nothing there to read the fields, so most hosts answer with an error such as 405 Method Not Allowed, or simply serve the page again.

The second is a secret. To send mail you need either an SMTP login or an API key for an email service. Anything you put in a static page is public: visitors can open the page source and copy it. A key in client-side JavaScript would let anyone send mail as you, and browsers can't open SMTP connections anyway.

So the form has to hand its data to something that runs elsewhere and holds the secret for you. The choice is what that something is.

<figure class="wff-figure"><img src="/images/docs/getting-started/static-site-contact-form/static-site-contact-form-options-1600.webp" srcset="/images/docs/getting-started/static-site-contact-form/static-site-contact-form-options-800.webp 800w, /images/docs/getting-started/static-site-contact-form/static-site-contact-form-options-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="A static site cannot send email itself, so a contact form uses a mailto link, a serverless function or a form backend" width="1600" height="900" loading="lazy" decoding="async"><figcaption>The three ways out for a static form: the visitor's mail app, your own function, or a hosted endpoint.</figcaption></figure>

## Static Form Options Compared

| Option | What you set up | Trade-offs |
|---|---|---|
| `mailto:` link or form action | Nothing | Opens the visitor's mail app, if they have one configured. Nothing is sent until they press send there, and your address is exposed to scrapers. |
| Your host's built-in forms | A setting on that host | Ties the form to one host. Moving hosts means rebuilding the form. |
| A serverless function | A function, an email provider account, API keys, spam checks | Full control, but you write and maintain the code, the spam protection and the email sending. |
| A form backend | A URL and a key in your HTML | No code to maintain. You rely on a service, so check its limits, its data handling and whether you can leave. |

### The `mailto` Option

A `mailto:` link costs nothing and needs no account. It also hands the work to the visitor. On a phone with a mail app set up, it works well enough. On a shared or work computer with no mail client configured, the click does nothing useful or opens an app the visitor never uses. You get no record of attempts that were never sent, and your address sits in the page for every scraper to collect.

### A Serverless Function

Vercel, Netlify and Cloudflare Pages can all run small functions next to your static files. A contact form function reads the posted fields, checks them, calls an email API with a secret stored in the host's settings, and answers the browser. It's a sound approach if you want to own every line. You also take on everything around the email itself: validation, spam filtering, rate limiting, logging failures, and keeping the email provider's sending domain set up. When you move hosts, the function usually has to be rewritten for the new platform.

### Your Host's Built-In Forms

Some hosts process forms for you. As of 13 December 2026, Netlify's documentation describes Netlify Forms as form handling built into Netlify hosting: Netlify finds forms in your HTML when it deploys the site, and submissions appear in the Netlify dashboard ([source](https://docs.netlify.com/forms/setup/)). It suits a site that will stay on Netlify. Our [Netlify Forms comparison](/compare/netlify-forms) has the details.

### A Form Backend

A form backend is a hosted endpoint that does the server part for you. Your form's action points at its URL, a hidden field carries a key, and the backend checks, stores and emails each submission. Nothing changes when you move hosts, because the form posts to the same URL from anywhere.

WebfreeForm is a form backend. It is open source under AGPL-3.0, so you can also [run your own copy](/self-host) on Cloudflare if you'd rather not rely on our hosted service.

## How A Form Backend Works

1. Your form's action points at the backend's URL, and a hidden field carries your access key.
2. The visitor submits. The browser posts the fields straight to the backend.
3. The backend checks the submission for spam, stores it and emails it to you.
4. The visitor lands on your thank-you page, or sees a message on the page if you submit with JavaScript.

With WebfreeForm, steps 3 and 4 look like this: the submission is queued and the visitor gets an answer straight away, then it is saved to your dashboard and one email goes to each verified recipient on the form.

## Set Up A Contact Form Without A Server

1. [Get a free access key](https://app.webfreeform.com/login?signup=1) and create a form.
2. Paste the form into your page:

   ```html
   <form action="https://api.webfreeform.com/submit" method="POST">
     <input type="hidden" name="access_key" value="YOUR_ACCESS_KEY" />
     <label for="name">Name</label>
     <input id="name" type="text" name="name" autocomplete="name" required />
     <label for="email">Email</label>
     <input id="email" type="email" name="email" autocomplete="email" required />
     <label for="message">Message</label>
     <textarea id="message" name="message" required></textarea>
     <input type="checkbox" name="botcheck" style="display:none" tabindex="-1" autocomplete="off" />
     <button type="submit">Send</button>
   </form>
   ```

3. Deploy the page and send a test.

The form works with JavaScript turned off, because it is an ordinary HTML post. After a successful submission the browser is redirected to a thank-you page. The [HTML form to email](/docs/frameworks/plain-js) guide explains each line and adds an optional fetch script, and [add a contact form to your website](/docs/getting-started/quickstart) walks through the first test.

## Static Hosts And What They Need

The same block of HTML works on every host below, because the browser sends the data to our endpoint and the host only serves the page.

| Host | What it runs | Notes for your contact form |
|---|---|---|
| GitHub Pages | Static files only, optionally built with Jekyll | Paste the form into any page or include. The [Jekyll and GitHub Pages guide](/docs/frameworks/jekyll) has a ready include. |
| Netlify | Static files, plus Netlify Functions and Netlify Forms | Leave out the `netlify` and `data-netlify` attributes, so Netlify doesn't try to handle the form itself. |
| Vercel | Static files, plus serverless functions | Works the same for a static export or a server-rendered app. See the [Next.js guide](/docs/frameworks/nextjs). |
| Cloudflare Pages | Static files, plus Pages Functions | No function needed. WebfreeForm itself runs on Cloudflare Workers. |
| Amazon S3 | Objects from a bucket, often behind CloudFront | No code runs in the bucket, so a form backend is the simplest route. |
| Any web server | Whatever you configure | Useful when you can't or don't want to run PHP or another server language. |

Once the site is live, add its domain under **Allowed domains** in the form's settings. Submissions from other sites are then refused, while tests from localhost keep working.

## Guides By Tool

| You build with | Guide |
|---|---|
| Plain HTML, any host | [HTML form to email](/docs/frameworks/plain-js) |
| Hugo | [Hugo contact form](/docs/frameworks/hugo) |
| Jekyll or GitHub Pages | [Jekyll and GitHub Pages contact form](/docs/frameworks/jekyll) |
| Eleventy (11ty) | [Eleventy contact form](/docs/frameworks/eleventy) |
| Astro | [Astro contact form](/docs/frameworks/astro) |
| Next.js, including static export | [Next.js contact form](/docs/frameworks/nextjs) |
| Nuxt, including `nuxi generate` | [Nuxt contact form](/docs/frameworks/nuxt) |
| React | [React contact form](/docs/frameworks/react) |
| Vue | [Vue contact form](/docs/frameworks/vue) |
| Svelte and SvelteKit | [Svelte and SvelteKit contact form](/docs/frameworks/svelte) |

## Things To Check Before Going Live

- Keep the honeypot, then add a captcha such as [Cloudflare Turnstile](/docs/features/turnstile) and list your domain under allowed domains. See [Spam protection](/docs/features/spam-protection).
- For the thank-you page, use a full URL on your own domain in the redirect field. See [Redirects](/docs/forms/redirects).
- Send yourself a test and mark it "Not spam" if it lands in junk. See [Contact form emails going to spam](/docs/help/emails-in-spam).
- The Free plan includes 500 submissions a month across all your forms. See [pricing](/pricing).
- Submissions are kept for 30 days on Free and then deleted automatically, so export CSV from the dashboard if you need them longer. See the [data handling reference](/docs/help/security-privacy).

## Static Site Contact Form FAQ

### Can I Use PHP On A Static Host?

No. A PHP mail script needs a server that runs PHP, and static hosts don't. That's the usual reason people move a contact form to a form backend when they leave shared hosting for GitHub Pages or Netlify.

### Does The Form Need JavaScript?

No. A plain HTML post works in every browser. JavaScript is optional and only changes what the visitor sees after sending: a message on the page instead of a new page. See [JavaScript form submit](/docs/forms/javascript).

### What If WebfreeForm Is Down Or Goes Away?

Your site keeps working, because only the form depends on us. The code is open source, so you can run your own copy on a Cloudflare account and change one URL in your form. Submissions can be exported as CSV from the dashboard at any time.

### Is A Serverless Function Cheaper?

Often both cost nothing at small volumes. The difference is the work: a function is code you write, secure and update yourself, while a form backend is a URL you paste. Pick the function if you need custom logic that a form backend can't do.

## Related

- [Hidden form fields reference](/docs/forms/reserved-fields)
- [FAQ and troubleshooting](/docs/help/faq)
- [Migrating from Web3Forms](/docs/reference/migrating-from-web3forms) and [from Formspree](/docs/reference/migrating-from-formspree)
