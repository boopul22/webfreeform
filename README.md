<div align="center">

<a href="https://webfreeform.com"><img src=".github/assets/banner.webp" alt="WebfreeForm: the open-source form backend. Point any HTML form at one URL and get every submission by email." width="100%"></a>

<br>

**Point any HTML form at one URL and get every submission by email.**<br>
An open-source **Web3Forms alternative**: use the free hosted plan or self-host it on Cloudflare.

<p>
  <a href="https://webfreeform.com"><b>Website</b></a> ·
  <a href="https://webfreeform.com/docs/getting-started/quickstart"><b>Quick start</b></a> ·
  <a href="https://webfreeform.com/docs"><b>Docs</b></a> ·
  <a href="https://webfreeform.com/compare/web3forms"><b>vs Web3Forms</b></a> ·
  <a href="https://webfreeform.com/docs/self-hosting/cloudflare"><b>Self-host</b></a> ·
  <a href="https://webfreeform.com/pricing"><b>Pricing</b></a>
</p>

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-e4f222?style=flat-square&labelColor=0f1011" alt="Licence: AGPL-3.0"></a>
  <a href="https://github.com/webfreeform/webfreeform/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/webfreeform/webfreeform/ci.yml?branch=main&style=flat-square&labelColor=0f1011&label=CI" alt="CI status"></a>
  <a href="https://webfreeform.com/docs/self-hosting/cloudflare"><img src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-f38020?style=flat-square&labelColor=0f1011&logo=cloudflare&logoColor=white" alt="Runs on Cloudflare Workers"></a>
  <a href="https://webfreeform.com/pricing"><img src="https://img.shields.io/badge/free%20plan-500%20submissions%2Fmonth-e4f222?style=flat-square&labelColor=0f1011" alt="Free plan: 500 submissions a month"></a>
  <a href="https://github.com/webfreeform/webfreeform/stargazers"><img src="https://img.shields.io/github/stars/webfreeform/webfreeform?style=flat-square&labelColor=0f1011&color=e4f222" alt="GitHub stars"></a>
</p>

</div>

## Why WebfreeForm?

Static sites have no server, so a contact form has nowhere to send its data. WebfreeForm is that server: your form posts to `https://api.webfreeform.com/submit`, and each submission is stored, checked for spam and emailed to the addresses you have verified. You need no backend code, no SDK and no JavaScript.

- **Free, with every feature.** The free plan has 500 submissions a month and nothing locked behind an upgrade.
- **Open source.** Read the code, run your own copy, or send a fix. AGPL-3.0.
- **Works like Web3Forms.** It uses the same field names (`access_key`, `subject`, `redirect`, `botcheck`) and the same `{ success, message, data }` JSON responses, so moving a form means changing the URL and the key. [Migration guide](https://webfreeform.com/docs/reference/migrating-from-web3forms) · [Full comparison](https://webfreeform.com/compare/web3forms)
- **Runs on Cloudflare's edge.** One Worker with D1, KV, Queues and Email Sending. Self-host it on your own account.

<p align="center"><img src=".github/assets/how-it-works.webp" alt="Your website's form sends to WebfreeForm, which delivers each message to a verified inbox" width="720"></p>

## Quick start

1. [Get a free access key](https://app.webfreeform.com/login?signup=1). You sign in with an emailed link, so there's no password.
2. Paste this into any page and replace `YOUR_ACCESS_KEY`:

```html
<form action="https://api.webfreeform.com/submit" method="POST">
  <input type="hidden" name="access_key" value="YOUR_ACCESS_KEY" />
  <input type="text" name="name" placeholder="Name" required />
  <input type="email" name="email" placeholder="Email" required />
  <textarea name="message" placeholder="Message" required></textarea>
  <!-- Honeypot: real visitors never see or fill this -->
  <input type="checkbox" name="botcheck" style="display:none" tabindex="-1" autocomplete="off" />
  <button type="submit">Send message</button>
</form>
```

3. Send yourself a test. It arrives in your inbox and in the dashboard.

There are guides for [React](https://webfreeform.com/docs/frameworks/react), [Next.js](https://webfreeform.com/docs/frameworks/nextjs), [Vue](https://webfreeform.com/docs/frameworks/vue), [Svelte](https://webfreeform.com/docs/frameworks/svelte), [Astro](https://webfreeform.com/docs/frameworks/astro), [Hugo](https://webfreeform.com/docs/frameworks/hugo), [Jekyll](https://webfreeform.com/docs/frameworks/jekyll), [Eleventy](https://webfreeform.com/docs/frameworks/eleventy) and [plain JavaScript](https://webfreeform.com/docs/forms/javascript).

## Features

| | |
|---|---|
| 📨 **Email notifications** | One email per verified recipient, reply-to set to the sender, with custom subjects and templates. [Docs](https://webfreeform.com/docs/features/email-notifications) |
| 🛡️ **Spam protection** | Honeypot, keyword and link rules, an AI spam check, and optional Turnstile, hCaptcha or reCAPTCHA. Spam is stored, never emailed. [Docs](https://webfreeform.com/docs/features/spam-protection) |
| 📥 **Dashboard inbox** | Search, star, archive, spam folder, insights and CSV export. [Docs](https://webfreeform.com/docs/features/dashboard) |
| 📎 **File uploads** | Files are stored privately in R2, with download links that expire. [Docs](https://webfreeform.com/docs/features/file-uploads) |
| ↩️ **Autoresponder** | A plain-text reply to the person who filled in the form. [Docs](https://webfreeform.com/docs/features/autoresponder) |
| 🔗 **Integrations** | Webhooks, Slack, Discord, Zapier, Make and n8n. [Docs](https://webfreeform.com/docs/features/webhooks) |
| 🧑‍💻 **Submissions API** | Read and manage submissions with an API key. [Docs](https://webfreeform.com/docs/reference/submissions-api) |
| 🤖 **MCP server** | Let AI assistants create forms and read submissions, with OAuth. [Docs](https://webfreeform.com/docs/reference/mcp-server) |
| 🔒 **Privacy** | IPs are stored only as an HMAC hash, and captcha secrets are encrypted at rest. [Docs](https://webfreeform.com/docs/help/security-privacy) |

<p align="center"><img src=".github/assets/dashboard.webp" alt="The WebfreeForm dashboard: a form's submissions inbox with insights, filters and export" width="100%"></p>

## Hosted or self-hosted

| | Hosted at webfreeform.com | Self-hosted |
|---|---|---|
| Setup | Sign up and copy a key | Your own Cloudflare account, about 30 minutes |
| Cost | Free plan, or Pro and Agency for higher limits | Cloudflare's own usage pricing |
| Limits | 500 submissions a month on Free | Whatever your account allows |
| Updates | Automatic | `git pull` and deploy |

Self-hosting guide: [webfreeform.com/docs/self-hosting/cloudflare](https://webfreeform.com/docs/self-hosting/cloudflare) and [docs/runbooks/deploy.md](docs/runbooks/deploy.md).

## Architecture

### System overview

Everything runs in one Cloudflare Worker (lime borders). It serves the site, the API and the dashboard, and processes the queue.

```mermaid
flowchart LR
    visitor(["Visitor"]) -- "POST /submit" --> hono["Worker: Hono API<br/>api.your-domain"]
    hono -- enqueue --> queue[["Queues<br/>wff-jobs + DLQ"]]
    queue --> consumer["Worker: queue consumer"]
    consumer --> mail["Email Sending"]
    mail --> inbox(["Verified inbox"])
    consumer --> d1[("D1<br/>forms, submissions")]

    hono -.-> kv[("KV<br/>form cache, IP blocks")]
    hono -.-> rl{{"Rate Limiting<br/>per IP, per key"}}
    hono -.-> r2[("R2<br/>file uploads")]

    owner(["Form owner"]) --> spa["Worker: dashboard<br/>app.your-domain"]
    spa --> d1
    reader(["Reader"]) --> astro["Worker: Astro site<br/>webfreeform.com"]
    cron["Worker: cron<br/>every 5 min"] --> d1

    classDef actor fill:#e4f222,stroke:#b8c41a,color:#08090a
    classDef worker stroke:#e4f222,stroke-width:2px
    class visitor,owner,reader,inbox actor
    class hono,consumer,spa,astro,cron worker
```

### Life of a submission

```mermaid
sequenceDiagram
    autonumber
    actor V as Visitor
    participant W as Worker (POST /submit)
    participant Q as Queue (wff-jobs)
    participant C as Consumer
    participant DB as D1
    participant E as Email Sending
    actor O as Form owner

    V->>W: Submit the form (HTML, JSON or multipart)
    W->>W: Rate limits, access key, allowed domains,<br/>honeypot, quota, captcha, files, spam filter
    W->>Q: Enqueue the submission
    W-->>V: 303 redirect or JSON { success: true }
    Q->>C: Deliver the job (retries on failure)
    C->>C: Owner's spam rules, daily IP cap, AI spam check
    C->>DB: Store it once (idempotent on id)
    alt Clean
        C->>DB: Re-check each recipient is still verified
        C->>E: One email per verified recipient
        E-->>O: New submission
        C->>Q: Webhooks, integrations, autoresponder
    else Spam
        Note over C,DB: Kept in the spam folder, never emailed
    end
```

### The /submit pipeline

```mermaid
flowchart TD
    start(["POST /submit"]) --> ip{"Under the IP limit<br/>and not blocked?"}
    ip -- yes --> parse["Parse the body<br/>form, JSON or multipart"]
    parse --> key{"Access key valid and<br/>under the key limit?"}
    key -- yes --> load["Load the form<br/>KV cache, then D1"]
    load --> active{"Form active?"}
    active -- yes --> origin{"Site on the allowed<br/>domains list?"}
    origin -- yes --> honey{"Honeypot empty?"}
    honey -- yes --> quota{"Monthly quota left?"}
    quota -- yes --> captcha{"Captcha passes?<br/>(when enabled)"}
    captcha -- yes --> files["Check files and<br/>save them to R2"]
    files --> spam["Keyword and link filter<br/>(marks spam, never blocks)"]
    spam --> enqueue["Enqueue to wff-jobs"]
    enqueue --> done(["303 redirect or JSON success"])

    ip -- no --> reject["Error response<br/>400 · 403 · 429"]
    key -- no --> reject
    active -- no --> reject
    origin -- no --> reject
    quota -- no --> reject
    captcha -- no --> reject
    honey -- "no (bot)" --> fake(["Quiet success,<br/>nothing stored"])

    classDef ok fill:#e4f222,stroke:#b8c41a,color:#08090a
    classDef bad fill:#3a1518,stroke:#a33a3f,color:#ffd7d9
    class start,done ok
    class reject,fake bad
```

Key files:

| Path | What it is |
|---|---|
| `src/worker.ts` | Worker entry: host routing, API, security headers, queue and cron handlers |
| `src/server/submit.ts` | The `/submit` pipeline |
| `src/server/consumer.ts` | Queue consumer (store, fan out, send) |
| `src/server/captcha/`, `src/server/ratelimit/`, `src/server/origin.ts` | Captcha, rate limits, allowed domains, redirect rule |
| `src/server/headers.ts` | CSP and security headers |
| `src/server/app/`, `src/server/auth/` | Dashboard API and magic-link auth |
| `packages/dashboard/` | Dashboard SPA (Vite + React) |
| `migrations/` | D1 schema |
| `cloudflare.config.ts` | Bindings, triggers and domains, with separate development and production modes |

## Local development

You need Node 22 or newer and pnpm 12.

```sh
pnpm install
pnpm dev                                   # Astro + Worker on http://localhost:4321 (or the next free port)
pnpm --filter @webfreeform/dashboard dev  # dashboard on http://localhost:5173, proxies /api and /submit
```

- **No Cloudflare account is needed.** D1, KV, Queues and rate limits are simulated locally. Migrations apply on the first request.
- **Emails are never sent in development.** They are written to a `dev_outbox` table. Open `/dev/inbox` to read them.
- **Demo form.** Seed it with `curl -XPOST http://localhost:4321/__dev/seed`. Its access key is `00000000-0000-4000-8000-00000000d3e0`.
- **Phone or LAN testing.** `pnpm dev` runs `astro dev --host`, which listens on every interface. Open the "Network" URL it prints, for example `http://192.168.1.20:4322`, from a phone on the same Wi-Fi.

Checks:

```sh
pnpm test                         # vitest unit tests (tests/unit)
./node_modules/.bin/astro check   # types
./node_modules/.bin/astro build   # production build into .cloudflare/output
```

Try a submission:

```sh
curl -XPOST http://localhost:4321/submit -H 'content-type: application/json' \
  -d '{"access_key":"00000000-0000-4000-8000-00000000d3e0","name":"Ada","email":"ada@example.com","message":"Hello"}'
```

## Deploy / self-host

Follow [the self-hosting guide](https://webfreeform.com/docs/self-hosting/cloudflare) or [docs/runbooks/deploy.md](docs/runbooks/deploy.md). In short:

1. Get Workers Paid and add the domain to Cloudflare.
2. Onboard the sending domain in Email Sending.
3. Copy `.deploy.env.example` to `.deploy.env` and fill in your hosts.
4. Set the `SECRET_KEY` secret.
5. Build (dashboard, then site).
6. Apply the D1 migrations.
7. Run `cf deploy`.

CI is in `.github/workflows/ci.yml`. The manual production deploy is `.github/workflows/deploy.yml`.

## Compared with other form backends

| | WebfreeForm | Web3Forms | Formspree | FormSubmit |
|---|---|---|---|---|
| Open source | ✅ AGPL-3.0 | Not documented | Not documented | Not documented |
| Self-host | ✅ On your Cloudflare account | Not documented | Not documented | Not documented |
| Full comparison | | [Read](https://webfreeform.com/compare/web3forms) | [Read](https://webfreeform.com/compare/formspree) | [Read](https://webfreeform.com/compare/formsubmit) |

"Not documented" means the provider's public pages don't say. Each comparison page lists its sources and the date we checked them. See also [Netlify Forms](https://webfreeform.com/compare/netlify-forms) and [all alternatives](https://webfreeform.com/alternatives).

## Who makes it

WebfreeForm is built and run by **[Bipul Kumar](https://bipul.online/)** ([@boopul22](https://github.com/boopul22)), an independent web builder from India. It is a one-person project, so an issue or a message through [the contact form](https://webfreeform.com/contact) reaches the person who writes the code.

## Contributing

Issues and pull requests are welcome. For anything larger than a small fix, please open an issue first so we can agree on the approach. Run `pnpm test` and `./node_modules/.bin/astro check` before you send a pull request.

## Security

Please don't open a public issue for a vulnerability. [SECURITY.md](SECURITY.md) explains how to report one privately.

## License

[GNU Affero General Public License v3.0](LICENSE). If you run a modified version as a network service, you must offer your users its source code.

The WebfreeForm name and logo are not covered by the licence. If you run your own copy for other people, please give it a different name.

<div align="center">
<br>
<a href="https://webfreeform.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.png">
    <img src=".github/assets/logo-light.png" alt="WebfreeForm" width="160">
  </picture>
</a>
<br>
<sub>Made for people who just want their contact form to work. If it helps you, a ⭐ helps others find it.</sub>
</div>
