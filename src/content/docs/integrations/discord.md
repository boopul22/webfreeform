---
title: Send Form Submissions To Discord
description: Post each WebfreeForm submission to a Discord channel with a channel webhook. Setup steps, the message format and how mentions are blocked.
section: Features
order: 9
navTitle: Discord
seoTitle: "Send Form Submissions To Discord | WebfreeForm"
updated: 2026-12-13
---

WebfreeForm can post every clean form submission to a Discord channel through a channel webhook. You don't need to add a bot to your server.

## Set Up The Discord Integration

1. In Discord, open the channel's settings, then **Integrations**, then **Webhooks**, and choose **New Webhook**. Give it a name and copy its URL.
2. In the WebfreeForm dashboard, open the form, go to **Integrations**, and choose **Add** next to Discord. Paste the URL.
3. Choose **Send test** from the menu next to it to check that a message arrives.

We accept `https://discord.com/api/webhooks/...` URLs. Older `discordapp.com` URLs work too; we change them to `discord.com`. Keep the URL private, because anyone who has it can post to the channel.

## What The Message Looks Like

Each submission arrives as one embed: the form name as the title, one entry per field, links to any uploaded files, the submission id in the footer and the time it was sent. Mentions are always blocked, so `@everyone`, role and user mentions in a submission never notify anyone. Markdown characters are escaped, so a visitor can't add formatted links or hide text.

An embed holds up to 24 fields. Longer submissions show a note, and the full submission stays in the dashboard.

## When Discord Stops Accepting Messages

If someone deletes the webhook in Discord, we switch the integration off at once and email you. Create a new webhook, choose **Change URL** in the dashboard, then switch it back on. When Discord asks us to slow down, we wait as long as it says before trying again.

## Related

- [Form webhooks and integrations](/docs/features/webhooks)
- [Slack](/docs/integrations/slack)
- [Telegram](/docs/integrations/telegram) (coming soon)
