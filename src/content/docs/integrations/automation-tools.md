---
title: Connect Forms To Zapier, Make, n8n And Pipedream
description: Send WebfreeForm submissions to Zapier, Make, n8n or Pipedream with a webhook, then on to thousands of other apps. Step-by-step setup for each tool.
section: Features
order: 12
navTitle: Zapier, Make, n8n, Pipedream
seoTitle: "Zapier, Make, n8n And Pipedream | WebfreeForm"
updated: 2026-12-13
---

Automation tools can take a WebfreeForm submission and pass it to a CRM, a database, a calendar or almost any other app. Each of them can receive a [webhook](/docs/features/webhooks), so the setup is the same: the tool gives you a URL, you add it as a webhook on your form, and you map the fields.

Every request has the same JSON body: `form_id`, `submission_id`, `submitted_at`, `fields` (an object with one key per form field) and `attachments`. In each tool, the form's fields appear under `fields`.

## Zapier

1. Create a Zap. For the trigger, choose **Webhooks by Zapier**, then **Catch Hook**, and copy the custom webhook URL.
2. In WebfreeForm, open the form's **Integrations** tab, choose **Add** next to Webhook and paste the URL.
3. Choose **Send test** from the webhook's menu. In Zapier, choose **Test trigger**; the sample submission appears.
4. Add the action you want, for example a row in a database or a contact in your CRM, and map the `fields` values to it.

Webhooks by Zapier needs a paid Zapier plan.

## Make

1. Create a scenario and add the **Webhooks** module **Custom webhook**. Choose **Add**, name it and copy the address.
2. Add the address as a webhook in WebfreeForm and choose **Send test**. Make reads the structure from the test.
3. Add the next modules and map the fields.

## n8n

1. Add a **Webhook** node with the HTTP method `POST`. Copy the production URL; the test URL only works while the editor is listening.
2. Add it as a webhook in WebfreeForm. Your n8n instance must be reachable on a public `https` address.
3. To check the signature, add a **Code** node that computes an HMAC-SHA256 of the timestamp, a dot and the raw body with your signing secret, as shown in [Check the signature](/docs/features/webhooks#check-the-signature). Turn on **Raw Body** in the Webhook node's options so the bytes match.

## Pipedream

1. Create a workflow with the **HTTP / Webhook** trigger and copy its URL.
2. Add it as a webhook in WebfreeForm and choose **Send test**.
3. Use `steps.trigger.event.body.fields` in later steps. The signature header is in `steps.trigger.event.headers`.

## Tips For Every Tool

- Respond quickly. Most tools answer as soon as the request arrives; if yours runs long steps first, it may pass our 10-second limit and we'll retry, which can create duplicates.
- Use `submission_id` to ignore a submission you have already handled.
- Spam is never sent, so you don't need a spam filter in the workflow.

## Related

- [Form webhooks and integrations](/docs/features/webhooks)
- [Google Sheets](/docs/integrations/google-sheets)
- [Slack](/docs/integrations/slack)
