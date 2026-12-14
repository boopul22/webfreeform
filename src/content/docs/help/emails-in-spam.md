---
title: Why Are My Emails Going To Spam?
description: Why contact form emails go to spam or Promotions, how WebfreeForm sends them, and step-by-step fixes for Gmail, Outlook, Apple Mail and Yahoo.
section: Help
order: 1
navTitle: Emails Going To Spam
seoTitle: "Why Are My Emails Going To Spam? Fixes | WebfreeForm"
updated: 2026-12-13
---

If you are asking "why are my emails going to spam?" about your contact form, the short answer is that a form notification looks suspicious to a mail filter: it is automated, it comes from an address you have never written to, and it carries text typed by a stranger. That is why the first few notifications sometimes land in Spam, Junk or Gmail's Promotions tab. This page explains the reasons in plain words, what WebfreeForm does when it sends, and the steps that fix it in each mail app.

## First, Check Where The Submission Went

1. Open the form in the dashboard. If the submission is in the **Spam** tab, our content filter flagged it and it was never emailed. Click **Not spam** to move it to the inbox. Future messages like it will still be checked.
2. If the submission is in the **Inbox** tab, it was accepted and emailed. Carry on below.
3. If it is in neither, the email was never the problem. See [Nothing in the dashboard at all](/docs/help/faq#nothing-in-the-dashboard-at-all).

The dashboard is the easiest place to start because it tells you whether an email was sent at all. A message that never left us can't be in your junk folder.

## Why Contact Form Emails Go To Spam

Mail providers score every incoming message and pick a folder. Nobody outside Google, Microsoft, Apple or Yahoo knows the exact rules, but the signals fall into three groups.

<figure class="wff-figure"><img src="/images/docs/help/emails-in-spam/contact-form-emails-going-to-spam-reasons-1600.webp" srcset="/images/docs/help/emails-in-spam/contact-form-emails-going-to-spam-reasons-800.webp 800w, /images/docs/help/emails-in-spam/contact-form-emails-going-to-spam-reasons-1600.webp 1600w" sizes="(min-width: 768px) 720px, 100vw" alt="Diagram of a contact form email checked for sender, content and recipient filters before landing in Inbox or Spam" width="1600" height="900" loading="lazy" decoding="async"><figcaption>Each mailbox provider weighs the sender, the content and your own filters before it picks a folder.</figcaption></figure>

### The Sender Is New To You

Filters trust senders you have replied to or saved as a contact. A notification address you have never written to starts with no history in your mailbox. Filters also look at whether the sending domain proves who it is with SPF, DKIM and DMARC, and at how other people treat mail from that domain.

### The Content Looks Like Spam

Form notifications contain whatever a visitor typed. If a bot fills your form with links to a casino or an "SEO services" pitch, the notification carrying it looks like spam, because it is. Several of those in a row can teach your provider to file every notification from the same address as junk.

### Your Own Filters And Your Company's Rules

Rules you set up yourself, a full mailbox, or filters run by your company's IT team can all move a message before you see it. Company filters in Google Workspace or Microsoft 365 can override your personal settings.

### Promotions Is Not Spam

Gmail's Promotions tab is part of your inbox. A notification filed there was delivered and is just sorted away from Primary. Mail in Spam is treated as suspicious and deleted automatically after 30 days, so moving notifications out of Spam matters more.

## Check The Recipient

Open **Linked emails** in your account:

- The address must be **Verified**. A **Pending** address gets nothing until someone clicks its confirmation link.
- If the address shows as unsubscribed, someone clicked the unsubscribe link in a notification. Send a new confirmation to turn notifications back on.
- If it shows as **Bounced**, Cloudflare reported the address as undeliverable and we stopped sending to it. Fix the mailbox, then [contact us](/contact) so we can check the address again.
- Make sure the address is picked in the form's **Email notifications** settings.

## How WebfreeForm Sends Your Notifications

- We only email addresses that clicked a confirmation link, so nobody receives our mail without asking for it. That keeps complaints low on the shared sending domain.
- Notifications come from `notifications@notify.webfreeform.com` and are sent through Cloudflare Email Sending, which publishes SPF, DKIM and DMARC records for that domain. Your `from_name` changes only the display name, never the address.
- The Reply-To header is set to the address in the form's `replyto` field if there is one, otherwise to the visitor's `email` field. Pressing Reply answers the visitor, not us.
- Each recipient gets a separate email. There are no CC or BCC lists, which filters often treat as bulk mail.
- Messages are plain: a text part and a simple HTML part, with no images, tracking pixels or link tracking.
- Every notification has a one-click unsubscribe link and the `List-Unsubscribe` headers that Gmail and Yahoo expect from automated senders.
- Submissions caught by the content filter, the honeypot or a captcha are never emailed.

None of this can guarantee a particular folder: each mailbox provider decides for itself. The [deliverability page](/deliverability) explains the SPF, DKIM and DMARC side in more detail.

## Fix Emails Going To Spam In Your Mail App

Filters learn from what you do with the first few messages, so these steps do the most good. The address to trust in every case is `notifications@notify.webfreeform.com`. Menu names change from time to time, so look for the closest match if a label differs.

### Gmail

1. Find the notification in **Spam** or **Promotions**.
2. In Spam, open it and click **Report not spam**. In Promotions, drag it to **Primary** and confirm that future messages should go there too.
3. Add `notifications@notify.webfreeform.com` to your contacts.
4. To be sure, create a filter: search `from:notifications@notify.webfreeform.com`, open the search options, choose **Create filter**, and tick **Never send it to Spam**. You can also tick **Categorise as: Primary** to keep notifications out of Promotions.

### Outlook And Microsoft 365

1. Open the message in **Junk Email** and choose **Not junk**. Outlook asks whether to trust the sender; say yes.
2. Add `notifications@notify.webfreeform.com` to **Safe senders** in the junk email settings. In Outlook on the web this is under Settings, Mail, Junk email.
3. If Focused Inbox puts notifications under **Other**, move one to **Focused** and choose to always move messages from this sender.

### Apple Mail And iCloud

1. Open the **Junk** mailbox, select the notification and click **Not Junk** (or move it to the inbox).
2. Add the sender to Contacts. Apple Mail trusts senders in your contacts when it filters junk.
3. On a Mac, you can also add a rule in Mail's settings that moves messages from `notifications@notify.webfreeform.com` to the inbox.

### Yahoo Mail

1. Open the **Spam** folder, select the notification and click **Not spam**.
2. Add the sender to your contacts.
3. In Settings, More settings, Filters, add a filter that sends mail from `notifications@notify.webfreeform.com` to the Inbox.

### Other Providers

Move the message out of Junk and add the sender to your contacts. Most providers treat known contacts as trusted.

### Company Mail (Google Workspace, Microsoft 365)

Admin filters can override your own settings, so a message can be quarantined before it reaches any folder you can see. Ask your administrator to allow mail from `notify.webfreeform.com`, ideally with a rule that also requires the message to pass authentication. That stops someone forging the address from getting the same free pass.

## Reduce Spam In The Form Itself

If junk submissions are reaching you, your provider may start filing every notification as spam. Three settings help, and all of them are included in Free:

- Keep the content filter on. It flags submissions with more than three links or common spam phrases, stores them in the Spam tab and never emails them.
- Add a captcha such as [Cloudflare Turnstile](/docs/features/turnstile), so bots without a valid token are refused before anything is stored.
- List your site under allowed domains, so other websites can't post to your form with your access key.

See [Spam protection](/docs/features/spam-protection) for how each one works.

## Common Questions

### Why Do Some Notifications Arrive And Others Go To Spam?

Filters judge each message, including the text the visitor typed. A short "Can you call me back?" and a message full of links get different scores even though they come from the same address.

### Will Changing `from_name` Help?

It changes only the name shown in your inbox. The sending address stays `notifications@notify.webfreeform.com`, so filters and safe-sender rules keep working. A clear name such as "Website enquiry" can make notifications easier to spot.

### Can I Send From My Own Domain?

Not on the hosted service. Notifications always come from `notify.webfreeform.com`. If you [self-host](/docs/self-hosting/cloudflare), you set your own sending address.

### Does Marking A Notification As Spam Hurt Me?

It teaches your provider to file the next one as spam too. If you don't want notifications any more, use the unsubscribe link at the bottom instead.

## When To Contact Us

If notifications still land in Spam after you have marked a few as safe and added the sender to your contacts, [contact us](/contact). Include the date and time of a notification that was misfiled and your mail provider. If your mail app shows message headers, include the `Authentication-Results` line, which tells us whether SPF, DKIM and DMARC passed.

## Related

- [Email notifications](/docs/features/email-notifications), for who gets emails and what they contain.
- [Deliverability](/deliverability), for how we send notifications: verified recipients, SPF, DKIM and DMARC.
- [FAQ and troubleshooting](/docs/help/faq)
- [Field reference](/docs/forms/reserved-fields), for `subject`, `from_name` and `replyto`.
