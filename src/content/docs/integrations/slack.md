---
title: Send Form Submissions To Slack
description: Post each WebfreeForm submission to a Slack channel with an incoming webhook. Setup steps, what the message looks like, and what happens when the webhook is removed.
section: Features
order: 8
navTitle: Slack
seoTitle: "Send Form Submissions To Slack | WebfreeForm"
updated: 2026-12-13
---

WebfreeForm can post every clean form submission to a Slack channel. It uses a Slack incoming webhook, so you don't install a bot or give us access to your workspace.

## Set Up The Slack Integration

1. In Slack, create an app for your workspace (or open one you already have), turn on **Incoming Webhooks**, and choose **Add New Webhook to Workspace**. Pick the channel.
2. Copy the webhook URL. It starts with `https://hooks.slack.com/services/`.
3. In the WebfreeForm dashboard, open the form, go to **Integrations**, and choose **Add** next to Slack. Paste the URL and give it a name, such as `#leads`.
4. Choose **Send test** from the menu next to it. A test message should appear in the channel.

We only accept URLs on `hooks.slack.com/services/`. Treat the URL like a password: anyone who has it can post to that channel. The dashboard never shows it again after you save it.

## What The Message Looks Like

Each message has a heading with the form name, one line per field (`name: value`), links to any uploaded files, and the submission id and time at the end. Every value is sent as plain text, so a visitor can't ping `@channel`, mention people or add formatted links. Slack link previews are off.

Long submissions are trimmed: a message shows up to 40 fields, and the rest stay in the dashboard.

## When Slack Stops Accepting Messages

If the webhook is deleted, the channel is archived or the app is removed, Slack refuses our requests. We switch the integration off straight away and email you, so nothing piles up. Create a new webhook, choose **Change URL** from the integration's menu, then switch it back on.

Temporary errors are retried after 1 minute, 5 minutes, 30 minutes, 2 hours and 12 hours. Every attempt shows in the **Delivery log**. See [form webhooks](/docs/features/webhooks) for the full retry rules.

## Related

- [Form webhooks and integrations](/docs/features/webhooks)
- [Discord](/docs/integrations/discord)
- [Email notifications](/docs/features/email-notifications)
