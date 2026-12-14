---
title: "Connect AI Assistants With The MCP Server"
description: "Connect Claude Code, Codex, Cursor, VS Code or OpenCode to WebfreeForm over MCP. Your agent creates the form, adds it to your site, sets it up and reads the submissions."
section: Reference
order: 4
navTitle: MCP server
seoTitle: "MCP Server For Form Submissions | WebfreeForm"
updated: 2026-12-14
---
The WebfreeForm MCP server lets an AI assistant do the form work for you. Ask your coding agent to "add a contact form to this site", and it creates the form, writes the code into your project with the access key filled in, locks the form to your domain and sends a test. Later, ask "what did people send through the contact form this week?" and it reads the answer from WebfreeForm. MCP (Model Context Protocol) is the open standard that Claude, Codex, Cursor, VS Code, OpenCode and other tools use to connect to outside data. It's on every plan, Free included.

The server address is:

```text
https://api.webfreeform.com/mcp
```

## The Quick Way: Copy A Setup Prompt

1. In the dashboard, open **MCP server** in the sidebar.
2. Pick your assistant and select **Copy prompt**.
3. Paste the prompt into the assistant. It adds the server and opens a sign-in page in your browser.
4. Choose what the assistant may do and select **Allow**. The assistant then lists your forms to show it worked.

The same page has the manual steps for each assistant, with commands you can copy. They are also below.

## How Sign-In Works

Most assistants sign in with OAuth, the same "Sign in with…" flow you know from other apps. You don't need an API key.

1. The assistant opens a WebfreeForm page in your browser. Sign in if you aren't already.
2. The page shows the app's name, where it will send you back to and your workspace. Choose its permissions:
   - **Read submissions** is always on.
   - **Read forms** and **Manage forms** are on by default. Manage forms lets the assistant create forms and change their settings, linked emails and integrations. It can't delete forms.
   - **Create submissions** is off unless you tick it.
3. Select **Allow**. The assistant gets a token and you're done.

The connection covers every form in your workspace. You'll find it under **Account → API keys → Connected apps**, where **Disconnect** ends its access straight away. A connection always uses your own workspace. To connect a team's forms, ask the team's owner to set it up.

If your client can't do OAuth, or you're connecting a script, [use an API key](#use-an-api-key-instead) instead.

## Claude Code

```bash
claude mcp add --transport http webfreeform https://api.webfreeform.com/mcp
```

Add `--scope user` to use it in every project. Then start Claude Code, type `/mcp`, choose `webfreeform` and select **Authenticate**.

## Codex

Add this to `~/.codex/config.toml`:

```toml
[mcp_servers.webfreeform]
url = "https://api.webfreeform.com/mcp"
```

Then sign in:

```bash
codex mcp login webfreeform
```

## OpenCode

Add this to `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "webfreeform": { "type": "remote", "url": "https://api.webfreeform.com/mcp", "enabled": true }
  }
}
```

Then sign in with `opencode mcp auth webfreeform`.

## Cursor

Add this to `~/.cursor/mcp.json`, or to `.cursor/mcp.json` in one project:

```json
{
  "mcpServers": {
    "webfreeform": { "url": "https://api.webfreeform.com/mcp" }
  }
}
```

Open **Cursor Settings → MCP** and select **Connect** (or **Needs login**) next to `webfreeform`.

## VS Code

Add this to `.vscode/mcp.json`:

```json
{
  "servers": {
    "webfreeform": { "type": "http", "url": "https://api.webfreeform.com/mcp" }
  }
}
```

Select **Start** above the server in the file. VS Code asks you to sign in.

## Claude On The Web And Desktop

1. In Claude, open **Settings → Connectors** and select **Add custom connector**.
2. Name it WebfreeForm and paste `https://api.webfreeform.com/mcp` as the URL. Leave the OAuth client fields empty.
3. Select **Connect** and approve access in WebfreeForm.
4. In a chat, turn the connector on from the tools menu.

## Set Up A Form From Your Coding Agent

Once the server is connected, ask in plain words, for example "add a contact form to this site with WebfreeForm and lock it to example.com". A typical run:

1. `create_form` makes the form and returns its access key. Submissions go to your account email unless you name other verified emails.
2. `get_form_code` returns code for the site's framework (HTML, JavaScript, React, Next.js, Astro, Vue or Svelte) with the access key filled in, plus the field rules. The agent adapts it to your design.
3. `update_form` sets `allowed_domains`, a `redirect_url` for a thank-you page, the email subject, spam protection or a captcha.
4. `add_integration` can send submissions to a webhook, Slack or Discord.
5. The agent sends a test from the site, or with `create_submission`, and checks it arrived.

Two steps still need a person. A new recipient email only receives submissions after someone clicks the link in its verification email. After `add_recipient_email`, the assistant tells you "WebfreeForm has sent you a verification email at you@example.com. You have to verify it to receive emails." and waits until you've done it. Telegram and Google Sheets connections are made in the dashboard. Deleting a form is also dashboard-only, because it deletes the submissions too.

## What The Assistant Can Do

An assistant only sees the tools it has permission for.

| Tool | What it does | Permission needed |
|---|---|---|
| `list_forms` | Lists your forms with their IDs, names and submission totals. | Read forms |
| `get_form` | Gets one form's access key, submit URL, recipients and main settings. | Read forms |
| `get_form_code` | Returns ready-to-paste form code for a framework, with the access key filled in. | Read forms |
| `list_recipient_emails` | Lists your linked emails and whether each is verified. | Read forms |
| `list_integrations` | Lists a form's integrations and whether each is working. | Read forms |
| `create_form` | Creates a form. Names must be unique in your account. | Manage forms |
| `update_form` | Changes name, website, redirect, allowed domains, email subject and sender, reply-to, recipients, spam protection, captcha, a simple autoresponder, or pauses the form. Only the fields sent change. | Manage forms |
| `duplicate_form` | Copies a form with its settings and recipients, under a new access key. | Manage forms |
| `add_recipient_email` | Links an email and sends it a verification link. | Manage forms |
| `add_integration` | Adds a webhook, Slack or Discord integration. A webhook's signing secret is returned once. | Manage forms |
| `list_submissions` | Lists a form's submissions, newest first, 20 at a time by default (up to 100). Can include spam and filter by date with `since` and `until`. | Read submissions |
| `get_submission` | Gets one submission with all its fields and links to any attached files. | Read submissions |
| `search_submissions` | Finds a form's submissions whose fields, email or subject contain some text (up to 40 characters). | Read submissions |
| `create_submission` | Adds a submission to a form. | Create submissions |

The form tools use the same checks as the dashboard: plan limits, unique names, verified recipients, and the rule that an autoresponder needs a captcha. An API key limited to some forms can change those forms but can't create new ones.

Results come back in the same JSON shape as the REST API. Each search looks through a form's 2,000 most recent submissions; when there are older ones, the assistant gets a cursor to keep searching.

`create_submission` goes through the same checks as `POST /v1/submissions`. The form has to be active, your monthly limit applies, the form's spam filter runs, and notifications and integrations fire as they would for a form post.

## Use An API Key Instead

API keys suit clients without OAuth, scripts and servers. They also let you limit access to some forms.

1. In the dashboard, open **Account → API keys** and select **New API key**.
2. Give it a name such as "Claude". Tick **Manage forms** if the assistant should create and set up forms. Leave **Create submissions** off unless you want it to add submissions.
3. If the assistant only needs some forms, limit the key to those forms.
4. Copy the key. It's shown once.

Then send it as a header. In Claude Code:

```bash
claude mcp add --transport http webfreeform https://api.webfreeform.com/mcp \
  --header "Authorization: Bearer YOUR_API_KEY"
```

In Codex, add `bearer_token_env_var = "WEBFREEFORM_API_KEY"` under `[mcp_servers.webfreeform]` and put the key in that environment variable. In OpenCode, add `"oauth": false` and `"headers": { "Authorization": "Bearer YOUR_API_KEY" }` to the server. Most other clients take the same `headers` object. In VS Code, use an input so the key isn't stored in the file:

```json
{
  "inputs": [
    { "type": "promptString", "id": "webfreeform-key", "description": "WebfreeForm API key", "password": true }
  ],
  "servers": {
    "webfreeform": {
      "type": "http",
      "url": "https://api.webfreeform.com/mcp",
      "headers": { "Authorization": "Bearer ${input:webfreeform-key}" }
    }
  }
}
```

Use a separate key for each assistant, so you can revoke one without breaking the others. Don't commit a file that holds a real key.

## For Client Authors

- Every message is a `POST` of one JSON-RPC 2.0 message, answered with one JSON response. There are no server-sent event streams and no sessions, so `GET` and `DELETE` answer `405`.
- Supported protocol versions are `2025-06-18`, `2025-03-26` and `2024-11-05`. Batched requests are not supported.
- Authorization follows the MCP authorization spec. A request without a valid token gets HTTP `401` with `WWW-Authenticate: Bearer resource_metadata="https://api.webfreeform.com/.well-known/oauth-protected-resource"`.
- Authorization server metadata is at `https://api.webfreeform.com/.well-known/oauth-authorization-server`. Clients register themselves (RFC 7591) as public clients and must use PKCE with `S256`. Send `resource=https://api.webfreeform.com/mcp`.
- Redirect URIs can be `https`, `http` on a loopback address (any port), or an app's own scheme such as `cursor://`.
- Access tokens last one hour. Refresh tokens last 60 days and change every time you use one.
- Scopes are `forms:read`, `forms:write`, `submissions:read` and `submissions:write`.

## Rate Limits

Each connected app and each API key has its own limits, shared with the REST API for keys. Every `POST /mcp` counts as one request, including the start-up handshake and the tool list.

| Limit | Value |
|---|---|
| Per app or key, per hour | 1,000 requests |
| Per app or key, burst | 50 requests in 10 seconds |
| Monthly submissions (`create_submission` only) | Your plan's limit |

Going over a limit returns HTTP `429` with `Retry-After`. Inside a tool, a refusal such as a missing permission or a form the key can't see comes back as a tool error the assistant can read.

## Security Notes

- Only allow apps you trust. The approval page shows the app's name and where it sends you back to; the name comes from the app itself.
- Disconnect an app under **Account → API keys → Connected apps** when you stop using it. Its access ends at once.
- Sign-in tokens only work on the MCP server, not on the REST API. They last an hour and renew themselves while the app is in use.
- Treat an API key like a password. Anyone with it can read every submission the key can see, so keep it out of shared chats, screenshots and public repositories.
- Keys are read-only unless you turn on **Create submissions** when you make them.
- A key limited to some forms can't see or add to any other form.
- Never put the key in a URL. A key found in a query string is revoked at once, as on the REST API.
- Revoke a key when you stop using the assistant. It takes effect within a minute.
- Submissions an assistant reads are sent to the AI provider behind it, under that provider's terms. Check that this fits your privacy policy before you connect a form that collects sensitive data.

## OpenAPI Spec

To build your own tools on the REST API instead, use the OpenAPI 3.1 description at `https://api.webfreeform.com/v1/openapi.json`. It needs no key.

## Related

- [Submissions REST API](/docs/reference/submissions-api)
- [Form submission API: POST /submit](/docs/reference/submit-api)
- [Webhooks](/docs/features/webhooks), if you'd rather have submissions pushed to you
