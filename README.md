# WebfreeForm

An open-source form backend for static sites, running on Cloudflare Workers.

Point any HTML form at `https://api.webfreeform.com/submit`, add one hidden `access_key` field, and each submission is stored and emailed to the addresses you have verified. You need no server and no JavaScript. The field names and responses follow the common Web3Forms conventions, so existing forms work after you change the URL and key.

> The hosted service runs at [webfreeform.com](https://webfreeform.com): Free has every feature, and Pro and Agency raise the limits. Self-hosting is free and has no limits beyond your own Cloudflare account. Guide: [Self-hosting on Cloudflare](https://webfreeform.com/docs/self-hosting/cloudflare).

## Features

- **Plain HTML forms**, `fetch()` with JSON, urlencoded or multipart bodies. HTML posts get a `303` redirect. JSON clients get `{ success, message, data }`.
- **Email only to verified recipients.** Each recipient confirms their address once, gets one email per submission, and can unsubscribe.
- **Spam protection:**
  - honeypot (`botcheck`)
  - keyword and link filter (spam is stored for review and never emailed)
  - optional Turnstile, hCaptcha or reCAPTCHA per form
- **Abuse controls:** per-IP and per-form rate limits, a one-hour IP block after a burst, and allowed-domain checks with `*.example.com` wildcards (localhost is always allowed for testing).
- **Privacy:** IPs are stored only as an HMAC hash. Captcha secrets are encrypted at rest (AES-GCM).
- **Dashboard** (React SPA) with magic-link sign-in, forms, submissions, spam folder and CSV export.
- **Runs on one Cloudflare Worker:** Astro for the site and docs, Hono for the API, D1, KV, Queues, the Rate Limiting binding and Cloudflare Email Sending.

## Architecture

```
                 ┌──────────────────────── Worker "webfreeform" ─────────────────────────┐
 webfreeform.com ──▶ fetch(): Astro site + docs (SSR/prerendered, CSP nonce per request)  │
 api.<domain> ──────▶ fetch(): Hono  POST /submit  GET /health   (CORS *)                  │
 app.<domain> ──────▶ fetch(): dashboard SPA shell (/_app/*)  +  /api/app, /api/auth (same-origin)
                 │    queue(): wff-jobs → ingest (store in D1) → notify (1 email per recipient)
                 │    scheduled(): */5 housekeeping (expired tokens, sessions)               │
                 └──┬──────────┬───────────┬──────────────┬──────────────┬───────────────────┘
                    D1         KV          Queues          Email Sending   Rate Limiting
                 (forms,    (form cache,  (wff-jobs +     (notify.<domain>) (per IP,
                 submissions) IP blocks)   DLQ)                              per key)

 /submit:  IP block / IP limit → parse → key format + key limit → form (KV→D1) → status
           → allowed domains → honeypot → captcha → spam filter → enqueue → 303 / JSON
 consumer: insert (idempotent) → counters → re-check recipients in D1 → send, one message each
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

Follow [docs/runbooks/deploy.md](docs/runbooks/deploy.md). In short:

1. Get Workers Paid and add the domain to Cloudflare.
2. Onboard the sending domain in Email Sending.
3. Set the `SECRET_KEY` secret.
4. Build (dashboard, then site).
5. Apply the D1 migrations.
6. Run `cf deploy`.

CI is in `.github/workflows/ci.yml`. The manual production deploy is `.github/workflows/deploy.yml`.

## Security

Please don't open a public issue for a vulnerability. [SECURITY.md](SECURITY.md) explains how to report one privately.

## License

[GNU Affero General Public License v3.0](LICENSE). If you run a modified version as a network service, you must offer your users its source code.

The WebfreeForm name and logo are not covered by the licence. If you run your own copy for other people, please give it a different name.
