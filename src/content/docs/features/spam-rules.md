---
title: Block Spam With Your Own Rules And An AI Check
description: "Per-form spam rules in WebfreeForm: block words, email addresses, email domains and countries, filter duplicate submissions, and use the AI spam check that is on by default."
section: Features
order: 8
navTitle: Spam Rules
seoTitle: "Form Spam Rules, Block Lists And AI Spam Check | WebfreeForm"
updated: 2026-12-14
---

Spam rules let you block spam on your form with lists you write yourself: words, email addresses, email domains and countries. You can also filter out duplicate submissions and ask an AI model to read the submissions that get past everything else. They sit on top of the [built-in spam protection](/docs/features/spam-protection) and are set per form, in the form's **Settings** under **Spam rules**.

A submission that matches a rule is stored in the form's **Spam** tab with a label that says which rule caught it. It is never emailed, never sent to your integrations and does not count towards your monthly limit. If a real message ends up there, open it and mark it as not spam.

## Blocked Words

Add one word or phrase per line. A submission is caught when any field, or the subject, contains one of them as a whole word, in any case. `sale` catches "Big SALE today" but not "wholesale". A phrase such as `guest post` also matches when the words are split by a line break or several spaces.

The Spam tab shows the label **Blocked word** with the word that matched.

## Blocked Emails And Email Domains

**Blocked emails** takes exact addresses, one per line. **Blocked email domains** takes domains such as `example.com`, and each one also blocks its subdomains, so `example.com` blocks `mail.example.com` as well. You can block a whole top-level domain by writing it with a leading dot, such as `.xyz`.

We check every address in the submission: the `email` field, the `replyto` field and any other field whose whole value is an email address.

Throwaway mail services such as Mailinator are already blocked by the built-in filter, so you do not need to add them.

## Blocked And Allowed Countries

Countries use two-letter codes, such as `GB`, `US` or `DE`. Type a code and press Enter to add it.

- **Block these countries** sends submissions from those countries to spam.
- **Only accept these countries** is an allow list. When it has any entries, submissions from every other country go to spam. Leave it empty to accept every country.

The country is the one Cloudflare sees for the visitor's connection, so a visitor on a VPN shows the VPN's country. Cloudflare uses `T1` for the Tor network, and you can block that like any other code. When the country is unknown, the submission is let through. Submissions sent through the [REST API](/docs/reference/submissions-api) carry no visitor country, so country rules do not apply to them.

## Duplicate Filter

Switch on **Filter duplicates** and pick a window from 1 to 1,440 minutes (one day). The default is 10 minutes. When the same answers reach the same form again within the window, the copy goes to spam with the label **Duplicate**. Case and extra spaces are ignored when comparing, so "Hello" and "hello " count as the same answer.

This catches double clicks on the submit button and scripts that send the same message over and over. We keep a keyed hash of the answers for the length of the window, never the answers themselves.

## AI Spam Check

The AI check is on for every form unless you turn it off. It reads each new submission that passed every other check and says whether it looks like spam, such as SEO offers, link-building pitches, scams or gibberish. If the model is at least 85% sure, the submission goes to spam with the label **AI check** and a short reason, such as "SEO or marketing offer".

A few things to know:

- The model reads the subject and the field values only, cut to 2,000 characters. It never sees the visitor's IP address, browser details or anything else about the request.
- The model is Jev, made by TypeSafe, and we reach it through OpenRouter. We ask for zero data retention, so the text is not stored after the answer and is not used to train models. Both companies are listed in the [privacy policy](/legal/privacy#processors).
- If the model is slow (more than four seconds), returns an error or gives an answer we cannot read, the submission is treated as clean. The check never loses a message.
- Each account has a daily number of AI checks. Once it is used up, submissions are stored as usual without the check until the next day (UTC).
- Like any filter, the AI can be wrong. Look in the Spam tab now and then, especially in the first days. If a real message lands there, open it and move it back to the inbox.
- To turn the check off for a form, open the form's **Settings**, find **Spam rules** and switch off **AI spam check**.
- On a self-hosted copy, the check uses Jev when the Worker has an `OPENROUTER_API_KEY` secret, and Cloudflare Workers AI when it doesn't.

## The Order Of The Checks

Spam rules run after the built-in checks, when the submission is stored:

1. The built-in checks: rate limits, allowed domains, honeypot, captcha and the content filter.
2. Your blocked words, emails, domains and countries.
3. The duplicate filter.
4. The daily limit of submissions from one visitor.
5. The AI check, for submissions that passed everything above.

Spam caught at an earlier step never reaches a later one, so the AI never reads a submission that a rule has already caught.

## Limits

| Plan | Entries in each list | AI checks per day |
|---|---|---|
| Free | 200 | 1,000 |
| Pro (coming soon) | 200 | 5,000 |
| Agency (coming soon) | 200 | 20,000 |

Words and phrases need at least 2 characters and at most 100. Changes to your rules apply to the next submission.

## Related

- [Form spam protection](/docs/features/spam-protection), the checks every form has.
- [Form submissions dashboard](/docs/features/dashboard), where the Spam tab lives.
- [Cloudflare Turnstile on an HTML form](/docs/features/turnstile)
