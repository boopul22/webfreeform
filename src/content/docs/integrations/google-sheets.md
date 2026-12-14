---
title: Send Form Submissions To Google Sheets
description: Add each WebfreeForm submission as a new row in Google Sheets, on every plan including Free. How to connect in two clicks, create or pick a spreadsheet, change the row format, and what access we ask Google for.
section: Features
order: 11
navTitle: Google Sheets
seoTitle: "Send Form Submissions To Google Sheets | WebfreeForm"
updated: 2026-12-14
---

WebfreeForm can add each clean form submission to Google Sheets as a new row. The integration is built in, so you don't need Zapier or another automation tool, and it is included on every plan, Free too. You connect your Google account once, then either let us create a spreadsheet or pick one you made yourself. Spam is never sent to the sheet.

## Connect Your Google Account

1. Open the form in the dashboard and go to the **Integrations** tab.
2. On the Google Sheets card, choose **Connect**.
3. Sign in to Google and allow access.

We ask Google only for the `drive.file` permission. With it, WebfreeForm can see the spreadsheets it creates for you and the ones you pick in the Google file picker. It can't see or open anything else in your Drive.

## Choose Where Rows Go

Back in the dashboard, a dialog asks **Where should submissions go?** There are two choices.

**Create a new spreadsheet** is the recommended one. The name is filled in for you, so choose **Create spreadsheet** and you're done. We make the spreadsheet in your Google Drive with a tab called `Submissions` and a header row ready.

**Use a spreadsheet I already have** opens the Google file picker. Select your spreadsheet and we add a tab called `Submissions` to it, so your own tabs and data are never touched. If it already has a `Submissions` tab, we use that one. Because of the `drive.file` permission, the spreadsheet has to be selected in the picker; pasting a link to it isn't enough.

Then choose **Send a test row**, and **Open spreadsheet** to see it.

## Row Format

New connections use **One column per field**: a bold header row that stays frozen at the top, a **Timestamp (UTC)** column, and one row per submission. When a submission has a field the header doesn't have yet, we add a column for it at the end. Existing columns are never moved or renamed, so you can add your own columns to the right, or sort and filter the sheet. Uploaded files appear in a `Files` column as download links.

To change it, open the **⋯** menu and choose **Row format**. You can switch to **All fields in one cell**, which puts the whole submission in a single cell with one `Name: value` line per field, handy when your form's fields change often. Under **Extra columns** you can also add **Submission ID**, to match a row to the submission in the dashboard, and **Form name**, which helps when several forms send rows to one spreadsheet.

## Manage The Connection

Open the **⋯** menu next to the connection for these options:

- **Send test** adds a test row, so you can check the setup.
- **Open spreadsheet** opens it in Google Sheets.
- **Row format** switches between the two formats and changes the extra columns.
- **Change spreadsheet** sends rows to a different spreadsheet.
- **Change sheet (tab)** sends rows to another tab in the same spreadsheet. Enter the tab's name; the tab must already exist.
- **Rename** changes the name shown in the dashboard.
- **View deliveries** shows each attempt and any error.
- **Remove** deletes the connection.

If a test row doesn't appear, **View deliveries** shows the error.

## What Gets Written

Values are written exactly as typed and never run as formulas. A value that starts with `=`, `+`, `-` or `@` gets a leading `'`, so a visitor can't put a formula in your sheet.

Only clean submissions are sent. Anything that lands in the Spam folder stays out of the spreadsheet.

## When Access Stops Working

If you remove WebfreeForm's access in your Google account, or delete the spreadsheet, we switch the integration off and email you. Connect Google Sheets again and choose a spreadsheet. Removing the connection in the dashboard also revokes our access at Google.

## Google Sheets On Other Form Backends

On WebfreeForm, Google Sheets is included on the Free plan. The other hosted form backends below either put it on a paid plan or reach Sheets through Zapier.

Checked 13 December 2026:

| Service | Google Sheets | Source |
|---|---|---|
| WebfreeForm | Built in and on the Free plan, with no Zapier needed. Create a new spreadsheet from the dashboard or pick your own, in either row format. Open source (AGPL-3.0). | This page |
| Web3Forms | Built in, marked beta in its docs. Needs the Pro plan. | [Web3Forms docs](https://docs.web3forms.com/getting-started/integrations/google-sheets) |
| Formspree | Google Sheets plugin on paid plans, starting with Personal (US$15 a month, billed monthly). | [Formspree plans](https://formspree.io/plans) |
| Forminit (formerly Getform) | On the paid Pro plan. | [Forminit pricing](https://forminit.com/pricing/) |
| Basin | From the Growth plan. Not on Free or Starter. | [Basin pricing](https://usebasin.com/pricing), [plan comparison](https://docs.usebasin.com/plan-comparison/) |
| Formspark | Not on Free. Included with the one-time paid Upgrade (US$25). | [Formspark pricing](https://formspark.io/pricing/) |
| Static Forms | Google Sheets sync on the Pro plan (US$9 a month). | [Static Forms pricing](https://staticforms.dev/pricing) |
| Netlify Forms | No built-in integration. Through Zapier only. | [Netlify docs](https://docs.netlify.com/manage/forms/notifications/) |
| Formcarry | No built-in integration. Through Zapier only. | [Formcarry](https://formcarry.com/integration/google-sheets) |

Plans and prices change, so check each vendor's page before you decide.

## Self-Hosting

A self-hosted instance uses its own Google Cloud project. Turn on the Sheets, Drive and Picker APIs, add the `drive.file` scope to the OAuth consent screen, add the redirect URI `https://<your app host>/oauth/google/callback`, and create a Picker API key. Then set `WFF_GOOGLE_PICKER_API_KEY`, `WFF_GOOGLE_PROJECT_NUMBER` and `WFF_GOOGLE_SHEETS_ENABLED=true`. Google Sheets uses the same Google client as Google sign-in. The deploy runbook in the repository (`docs/runbooks/deploy.md`) has the full steps.

## Related

- [Form webhooks and integrations](/docs/features/webhooks)
- [Form submissions dashboard](/docs/features/dashboard)
- [Zapier, Make, n8n and Pipedream](/docs/integrations/automation-tools)
