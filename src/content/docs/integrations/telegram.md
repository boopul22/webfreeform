---
title: Send Form Submissions To Telegram
description: Get each WebfreeForm submission as a Telegram message in a private chat, group or channel. How to connect a chat with the bot, and how messages are formatted.
section: Features
order: 10
navTitle: Telegram
seoTitle: "Send Form Submissions To Telegram | WebfreeForm"
updated: 2026-12-13
---

WebfreeForm can send every clean form submission to Telegram: to you in a private chat, to a group, or to a channel. Messages come from the WebfreeForm bot. You never create a bot or handle a bot token.

<span class="coming-soon">Coming soon</span>

On webfreeform.com, Telegram shows as **Coming soon** in the Integrations tab until our bot is live. The steps below describe how it works once it is switched on. Self-hosters can switch it on with their own bot (see [Self-Hosting](#self-hosting)).

## Connect A Chat With Open Telegram

This is the quickest way and works for private chats and groups.

1. Open the form in the dashboard, go to **Integrations**, and choose **Connect** next to Telegram.
2. Choose **Open Telegram** and press **Start** in the chat with the bot. For a group, choose **Add to a group** instead and pick the group.
3. The dashboard notices the new chat within a few seconds, and the bot posts a short confirmation.

The link works once and expires after 15 minutes. If someone else opens it first, the submissions go to their chat, so don't share it.

## Connect A Channel Or A Chat Id

Use this for a channel, or when you already know the chat id.

1. Add the bot to the chat. For a channel, make it an admin that can post messages.
2. In **Connect Telegram**, open **Chat id or channel** and enter the `@channelname` or the numeric chat id (groups and channels start with `-100`).
3. Choose **Send code**. The bot posts a 6-digit code in that chat.
4. Type the code in the dashboard and choose **Connect**.

The code check proves you can read the chat, so nobody can point the bot at a chat that isn't theirs. A code is valid for 15 minutes, and after 5 wrong tries you need a new one.

## What The Message Looks Like

Each message starts with "New submission" and the form name, then lists each field name and value, links to any uploaded files, and the submission id. Values are shown exactly as typed, in monospace: a visitor can't mention people, add links or change the formatting, and link previews are off. Telegram limits a message to 4,096 characters, so very long submissions are cut short with a note.

## When The Bot Is Removed

If you remove the bot from the group or channel, or block it, we switch the integration off and email you. Add the bot again and switch the integration back on, or connect the chat again. When a group becomes a supergroup, Telegram gives it a new id; we follow the change automatically.

## Self-Hosting

A self-hosted instance needs its own bot. Create one with @BotFather, then set the `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` Worker secrets and the `WFF_TELEGRAM_BOT_USERNAME` build variable, and register the bot's webhook once with Telegram's `setWebhook` method, pointing at `https://<your API host>/hooks/telegram`. Telegram stays **Coming soon** until all three values are set. The deploy runbook in the repository (`docs/runbooks/deploy.md`) lists the exact commands, and the [Cloudflare self-hosting guide](/docs/self-hosting/cloudflare) covers the rest of the setup.

## Related

- [Form webhooks and integrations](/docs/features/webhooks)
- [Slack](/docs/integrations/slack)
- [Discord](/docs/integrations/discord)
