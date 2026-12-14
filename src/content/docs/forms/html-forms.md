---
title: HTML Contact Form
description: An HTML contact form that sends email with no PHP or server. A complete, accessible example, every attribute explained, validation and why mailto falls short.
section: Building forms
order: 1
navTitle: HTML Contact Form
seoTitle: "HTML Contact Form That Sends Email: Example And Validation"
updated: 2026-12-14
---

An HTML contact form is a few inputs inside a form element, plus somewhere for the browser to send them. This page gives you a complete, accessible example you can copy, explains every attribute in it, shows how browser validation stops empty or malformed messages, and follows the POST from the visitor's browser to your inbox. Any standard HTML form can post to WebfreeForm; you don't need a framework or a line of JavaScript.

## A Complete HTML Contact Form Example

Replace `YOUR_ACCESS_KEY` with the key from your dashboard and paste this into any page:

```html
<form action="https://api.webfreeform.com/submit" method="POST">
  <input type="hidden" name="access_key" value="YOUR_ACCESS_KEY" />
  <input type="hidden" name="subject" value="New message from the website" />

  <p>
    <label for="cf-name">Your name</label>
    <input id="cf-name" type="text" name="name" autocomplete="name" required maxlength="120" />
  </p>

  <p>
    <label for="cf-email">Email address</label>
    <input id="cf-email" type="email" name="email" autocomplete="email" required />
  </p>

  <p>
    <label for="cf-phone">Phone (optional)</label>
    <input id="cf-phone" type="tel" name="phone" autocomplete="tel" />
  </p>

  <p>
    <label for="cf-topic">Topic</label>
    <select id="cf-topic" name="topic" required>
      <option value="">Choose one</option>
      <option>General question</option>
      <option>Quote request</option>
      <option>Support</option>
    </select>
  </p>

  <p>
    <label for="cf-message">Message</label>
    <textarea id="cf-message" name="message" rows="6" required minlength="10"></textarea>
  </p>

  <!-- Honeypot: hidden from people, often filled in by bots -->
  <input type="checkbox" name="botcheck" style="display:none" tabindex="-1" autocomplete="off" />

  <button type="submit">Send message</button>
</form>
```

When a visitor sends it, you receive an email with the name, email, phone, topic and message, and the submission appears in your dashboard. The access key, the subject and the honeypot are read as settings and never shown as content.

## Every Attribute Explained

Five parts of the form above do most of the work: the action URL, the hidden access key, the name on each field, the required attribute and the submit button. The first two send the data to the right form, and the last three decide what the visitor can send and what you receive.

<figure class="wff-figure"><img src="/images/docs/forms/html-forms/html-contact-form-anatomy-1600.webp" srcset="/images/docs/forms/html-forms/html-contact-form-anatomy-800.webp 800w, /images/docs/forms/html-forms/html-contact-form-anatomy-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="Anatomy of an HTML contact form: action URL, hidden access_key, name attribute, required field and submit button" width="1600" height="900" loading="lazy" decoding="async"><figcaption>Where the five parts sit in a contact form. The attributes among them get their own sections below.</figcaption></figure>

### `action`

The URL the browser sends the data to. For WebfreeForm it is our submit endpoint. You can also put the access key at the end of the URL, `https://api.webfreeform.com/submit/YOUR_ACCESS_KEY`, and leave out the hidden field. Both work the same way; if a key is in both places, the one in the URL wins.

### `method`

Use POST. We only accept POST requests. With the default GET method, the browser would put every field in the address bar and the request would be refused.

### `name`

The name is the label you see in the email and the dashboard, and the value is the content. An input without a name is never sent by the browser, so it can't reach us. Names are case sensitive and are shown exactly as you write them, spaces included, so `name="Company name"` reads well in the email.

### `type`

The type changes the keyboard on phones and what the browser checks. An email input expects something shaped like an address. A tel input shows a number pad but accepts any text, because phone formats vary. A url input expects a full address starting with a scheme. Choosing the right type costs nothing and catches typos early.

### `required`

The browser refuses to send the form while a required field is empty and points the visitor at it. On a select, the first option needs an empty value for required to work, as in the example above.

### `autocomplete`

Tells the browser what a field holds, so it can fill in the visitor's saved name, email or phone in one tap. Common values are name, email, tel, organization and street-address. It also helps people with motor or memory difficulties, and the accessibility guidelines ask for it on fields about the user.

### `label`, `for` And `id`

Each label's for attribute matches its input's id. Screen readers then read the label when the field gets focus, and a click on the label focuses the field, which gives a bigger target on touch screens.

### `minlength` And `maxlength`

Limits on the number of characters. A minimum of 10 on the message stops one-word submissions. Browsers stop typing at the maximum.

## The Minimum Form

```html
<form action="https://api.webfreeform.com/submit" method="POST">
  <input type="hidden" name="access_key" value="YOUR_ACCESS_KEY" />
  <input type="email" name="email" required />
  <button type="submit">Subscribe</button>
</form>
```

| Requirement | Why |
|---|---|
| `method="POST"` | We only accept `POST` requests. |
| `action="https://api.webfreeform.com/submit"` | This is the submit endpoint. |
| A hidden `access_key` input | It tells us which form, and therefore which inbox, the data belongs to. |
| At least one other named field | A form that only sends settings gets `400 The form has no fields to send.` |

## How The HTML Form POST Reaches WebfreeForm

When the visitor presses the button, the browser collects every named, enabled field and encodes it as URL-encoded text, the default for HTML forms:

```text
POST /submit HTTP/1.1
Host: api.webfreeform.com
Content-Type: application/x-www-form-urlencoded
Origin: https://example.com

access_key=YOUR_ACCESS_KEY&name=Ada+Lovelace&email=ada%40example.com&topic=Support&message=Hello...
```

The browser also adds an Origin or Referer header naming your page, which is how we check your allowed domains. We then check the rate limit, the access key, the allowed domains, the honeypot, your monthly allowance and the captcha if you use one. The submission is queued and the browser receives a 303 redirect to a thank-you page, so a refresh there won't send the form twice. You can choose that page yourself; see [redirect after form submit](/docs/forms/redirects).

A form with `enctype="multipart/form-data"` works too. Files arrive only when you turn uploads on for the form; until then the text fields arrive and the files are dropped. See [file uploads](/docs/features/file-uploads).

## Required Fields And Form Validation In HTML

Browsers check a form before sending it, using the attributes you have already seen. No JavaScript is needed.

| Attribute | What the browser checks |
|---|---|
| `required` | The field is not empty. For a checkbox, it is ticked. |
| `type="email"` | The value looks like an email address. |
| `type="url"` | The value is an absolute URL. |
| `minlength`, `maxlength` | The number of characters. |
| `min`, `max`, `step` | The range of a number or date. |
| `pattern` | The value matches a regular expression, for example `pattern="[0-9]{5}"` for a five-digit code. |

If a check fails, the browser shows its own message next to the first problem field and doesn't send anything.

<figure class="wff-figure"><img src="/images/docs/forms/html-forms/html-form-validation-flow-1600.webp" srcset="/images/docs/forms/html-forms/html-form-validation-flow-800.webp 800w, /images/docs/forms/html-forms/html-form-validation-flow-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="HTML form validation flow: the browser checks required fields and either asks the visitor to fix one or sends the POST" width="1600" height="900" loading="lazy" decoding="async"><figcaption>Client-side validation runs before the request leaves the browser.</figcaption></figure>

You can style invalid fields once the visitor has interacted with them, without flagging every empty field on page load:

```css
input:user-invalid,
textarea:user-invalid,
select:user-invalid {
  border-color: #e5484d;
}
```

To replace the browser's wording, call `setCustomValidity()` from a small script, or add the novalidate attribute to the form and run your own checks in JavaScript. The [JavaScript form submit guide](/docs/forms/javascript) shows that pattern.

Browser validation helps honest visitors. Anyone can send a request without your page, though, so WebfreeForm doesn't rely on it: we enforce our own limits, filter spam and accept only your allowed domains. We don't re-check which fields you marked required, because we don't see your HTML.

## Field Names Become Labels

Use readable names, because they are what you read in the email:

```html
<input type="text" name="Company name" />
<input type="tel" name="Phone" />
```

Two ordinary names have extra meaning. If the email field holds a valid address, it becomes the Reply-To of the notification, so you can reply to the visitor directly. The name field is used in the default email subject, for example "New submission: Contact form from Ada".

## Supported Input Types

Every input type that a browser submits as text works:

- `text`, `email`, `tel`, `url`, `number`, `range`, `color`, `search`, `password`
- `date`, `time`, `datetime-local`, `month`, `week`
- `textarea`
- `select`, including `select multiple`
- `radio` and `checkbox`
- `hidden`

File inputs work once you switch on **Accept file uploads** for the form, with up to 5 files and 10 MB per submission. Until then, a file sent with the form is ignored and the text fields still arrive. See [File uploads](/docs/features/file-uploads).

## Checkboxes And Multiple Values

When several inputs share the same name, their values are joined into one field, separated by a comma and a space.

```html
<fieldset>
  <legend>Which services interest you?</legend>
  <label><input type="checkbox" name="services" value="Design" /> Design</label>
  <label><input type="checkbox" name="services" value="Development" /> Development</label>
  <label><input type="checkbox" name="services" value="Hosting" /> Hosting</label>
</fieldset>
```

If the visitor ticks Design and Hosting, you receive `services: Design, Hosting`.

The PHP-style `name="services[]"` also works. The trailing brackets are removed, so it arrives as services too. The same joining applies to a multiple select.

An unticked checkbox is not sent by the browser at all, so it simply doesn't appear in the submission. If you want an explicit "no", use a radio group instead.

## Nameless Fields Are Dropped

Inputs without a name attribute, or with a blank one, are not sent. That's handy for UI-only inputs such as a "show password" toggle, and it's also the most common reason a field goes missing. If something you expect is not in the email, check that it has a name. Disabled fields are skipped by the browser too; use readonly if you want a fixed value sent.

Submit buttons are only sent when they have a name. Most forms leave it off.

## Special Field Names

A few names are reserved for settings such as the email subject or the redirect target. They are read by WebfreeForm and are not shown as form content. The full list is in the [hidden form fields reference](/docs/forms/reserved-fields). The most useful ones:

```html
<input type="hidden" name="subject" value="New enquiry from the website" />
<input type="hidden" name="redirect" value="https://example.com/thanks" />
```

## Limits

| Limit | Value | What happens when exceeded |
|---|---|---|
| Fields per submission | 100 | The request is rejected with `400 Too many fields (max 100).` |
| Characters per field name | 200 | Longer names are cut at 200 characters. |
| All field names and values together | 64,000 bytes | The request is rejected with `413 The submission is too large.` |
| Characters per value | 10,000 | Longer values are cut at 10,000 characters. Fields with the same name are joined, and the joined value has the same limit. |
| Request body (URL-encoded or JSON) | 1 MB | The request is rejected with `413 Request body is too large.` |
| Request body (multipart, including any file fields) | 10 MB | The request is rejected with `413 Request body is too large.` File fields are not stored yet. |

Rate limits and a monthly allowance also apply. The Free plan includes 500 submissions a month across all your forms; after that the endpoint answers 429 until the 1st of the next month. See [rate limits and the monthly limit](/docs/reference/submit-api#rate-limits-and-the-monthly-limit) and [pricing](/pricing).

## Accessibility Checklist

WebfreeForm doesn't change your markup, so accessibility is up to you. These habits cover most of it:

- Give every input a visible label connected with for and id. Placeholder text disappears as people type, so it can't replace a label.
- Use the right type so phones show the right keyboard.
- Add autocomplete to fields about the visitor.
- Mark optional fields as optional in the label, rather than marking every required one.
- Group related checkboxes or radios in a fieldset with a legend.
- Use a real button element with clear text such as "Send message".
- Keep the honeypot out of the tab order with tabindex="-1", as in the example, so keyboard users never land on it.

## Why Not Use A Mailto Form Action?

You can write `<form action="mailto:you@example.com" method="POST" enctype="text/plain">`, and browsers will accept it. Nothing is sent from your site, though. The browser hands the fields to the visitor's own email app as a draft, and the visitor still has to press send.

That falls short of a real contact form:

- Visitors who read mail in a browser tab, or on a work machine with no mail app set up, get nothing or an error.
- You can't show a thank-you page, because the browser never learns whether the message went.
- The message comes from the visitor's address and in their app's format, so you can't add a subject line, filter spam or keep a copy.
- Your address sits in the page source, where scrapers collect it.

Posting the form to an endpoint fixes all four. The visitor stays on your site, the message reaches your inbox, and the address you receive mail at never appears in the HTML.

## HTML Contact Form FAQ

### Can An HTML Form Send Email On Its Own?

No. A form only sends data to a URL. Something at that URL has to turn it into an email. With WebfreeForm, that is our endpoint. A mailto action opens the visitor's own mail app instead, which many visitors don't have set up.

### Do I Need PHP?

No. The form posts to our endpoint, so it works on static hosts that can't run PHP. See [static site contact form](/docs/getting-started/static-site-contact-form) for the background.

### Why Do I Get A Thank-You Page On webfreeform.com?

That's the default after a plain HTML post. Set your own page with the redirect field or the form's **Redirect after submit** setting.

### Can I Keep The Visitor On The Page?

Yes, by sending the same form with fetch and asking for JSON. See [JavaScript form submit](/docs/forms/javascript).

## Related

- [Hidden form fields reference](/docs/forms/reserved-fields) for subject, redirect, replyto and the other special names.
- [Spam protection](/docs/features/spam-protection) for the honeypot, captchas and allowed domains.
- [HTML form to email](/docs/frameworks/plain-js), a complete walk-through with an optional fetch script.
