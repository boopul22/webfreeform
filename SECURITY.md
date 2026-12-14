# Security Policy

## Reporting a vulnerability

Please report security problems privately. Don't open a public issue, pull request or discussion.

1. **GitHub:** use [Report a vulnerability](https://github.com/webfreeform/webfreeform/security/advisories/new) on this repository.
2. **Or the website:** [webfreeform.com/contact?topic=security](https://webfreeform.com/contact?topic=security).

Include what you found, the steps to reproduce it and the impact you expect. A proof of concept helps.

We aim to reply within 3 working days and to tell you within 10 working days whether we accept the report and what we plan to do. We'll credit you in the fix announcement unless you'd rather stay anonymous.

## Scope

In scope: this repository's code, and the hosted service at webfreeform.com, api.webfreeform.com and app.webfreeform.com.

When testing the hosted service:

- Use only accounts and forms you own.
- Don't read, change or delete other people's data. If you reach some by accident, stop and tell us.
- Don't run load tests or denial-of-service attacks, and don't send spam through forms.
- Don't use social engineering or attack Cloudflare's or Google's infrastructure.

Out of scope: missing security headers with no demonstrated impact, rate limits you can only hit with a large volume of requests, and reports from automated scanners with no proof of exploitation.

## Supported versions

Only the latest commit on `main` gets security fixes. If you self-host, keep your copy up to date.
