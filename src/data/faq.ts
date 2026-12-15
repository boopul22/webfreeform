/** FAQ content. The same arrays render the visible FAQ and the FAQPage JSON-LD. */

export interface FaqItem {
  q: string;
  a: string;
}

export const homeFaq: FaqItem[] = [
  {
    q: "Is WebfreeForm Really Free?",
    a: "Yes. The hosted Free plan has every feature, with 500 submissions a month and unlimited forms, and it stays free. Paid plans raise the limits, such as submissions and recipients. You can also run the open-source code on your own Cloudflare account, and we charge nothing for that.",
  },
  {
    q: "Do I Need PHP Or A Server For A Website Contact Form?",
    a: "No. Your form posts straight to https://api.webfreeform.com/submit, and we do the receiving, storing and emailing. That's why it works on static hosts such as GitHub Pages, Cloudflare Pages, Netlify and Vercel, where there is no PHP or mail server to call.",
  },
  {
    q: "How Do I Test My Contact Form?",
    a: "Submit it once, from your live site or from localhost, which is always allowed. The message appears in your dashboard straight away and in your inbox once you've confirmed your address. If the first one lands in spam, mark it as not spam so your mail provider learns.",
  },
  {
    q: "Can I Show A Thank-You Message Without Leaving The Page?",
    a: "Yes. Send the form with fetch and an Accept: application/json header and you get a JSON answer with success set to true or false. Use it to swap the form for your own message. Without JavaScript, the visitor is redirected to your thank-you page or ours.",
  },
  {
    q: "What Does \"Verified Recipient\" Mean?",
    a: "Before an address receives any submission, its owner clicks a confirmation link we email to it. Only confirmed addresses get notifications. Every notification has a one-click unsubscribe link, and you can remove an address from a form at any time.",
  },
  {
    q: "Will Every Email Land In My Primary Inbox?",
    a: "No one can promise that. Gmail, Outlook and other providers decide placement for each person. We send the way inbox providers reward: only to people who asked for the emails, one message per recipient, plain formatting, no tracking pixels, and authenticated sending with SPF, DKIM and DMARC.",
  },
  {
    q: "Is My Access Key A Secret?",
    a: "No. The access key sits in your page's HTML, so anyone can read it. It only tells us which form a submission belongs to; it can't read your submissions or change settings. Notifications only go to verified addresses, and you can list the domains allowed to use the key in the form's settings.",
  },
  {
    q: "What Do You Store, And For How Long?",
    a: "We store the fields your visitors submit so you can see them in your dashboard, plus the time, the page it came from, the browser and the country. We don't keep raw IP addresses; for rate limits we store a keyed hash. Submissions are deleted automatically after 30 days on Free and after 1 year on paid plans. Spam is deleted after 7 days.",
  },
  {
    q: "What Happens When I Reach 500 Submissions In A Month?",
    a: "We email you at 400 and again at 500. After that, new posts get a 429 reply and a short message for the visitor, and nothing is stored or sent until the count resets at 00:00 UTC on the 1st. Spam never counts towards the 500.",
  },
  {
    q: "Can I Switch From Another Form Service?",
    a: "Usually, yes. WebfreeForm accepts the field names most form backends use, such as access_key, subject, from_name, replyto, redirect and botcheck. You change the form's action URL and paste your new access key, and the rest of your markup stays the same. File uploads, ccemail and webhook work too, once you switch them on in the form's settings.",
  },
  {
    q: "Can I Use It With Claude, Codex Or Cursor?",
    a: "Yes. WebfreeForm has an MCP server, so a coding agent can create a form, add it to your site, set it up and read the submissions, without you copying keys. Open MCP server in the dashboard, pick your assistant and copy the setup prompt. Paste it into the assistant, then approve access in your browser. It works with Claude Code, Codex, OpenCode, Cursor, VS Code and the Claude app, on every plan.",
  },
  {
    q: "Can I Self-Host It?",
    a: "Yes. The whole service runs on Cloudflare Workers with D1, KV, Queues and Email Sending. Email Sending and Queues need the Workers Paid plan: about $5 a month, including 3,000 emails.",
  },
];

export const pricingFaq: FaqItem[] = [
  {
    q: "Is Free Really Every Feature?",
    a: "Yes. Captchas, the AI spam check, spam rules, webhooks, Slack, Discord, file uploads, the autoresponder, routing rules, the daily digest, the REST API, the MCP server and a team of 3 are all on Free. What changes between plans is the size of the limits: submissions, recipients per form, history, upload storage, API keys, seats and AI checks a day. Telegram and Google Sheets are built and switch on soon, on every plan.",
  },
  {
    q: "What Happens If I Go Over 500 Submissions?",
    a: "We email you at 400 and again at 500. After 500, new posts are turned away: a plain HTML form shows the visitor a short page saying the form isn't taking messages this month, and a fetch request gets a 429 reply with a Retry-After header. Nothing is stored or sent until the count resets at 00:00 UTC on the 1st. We don't charge overage, and nothing upgrades on its own.",
  },
  {
    q: "How Do I Pay For Pro Or Agency, And Can I Cancel?",
    a: "Open Billing in the dashboard and pick a plan, monthly or yearly. Pro is $15 a month or $149 a year, and Agency is $39 a month or $399 a year, plus sales tax or VAT where it applies. You pay by card on a Dodo Payments page, and Dodo sends the invoice. You can switch plans or cancel there at any time; after a cancel, the plan runs to the end of the period you paid for and the account goes back to Free. If you ask within 14 days of a payment, we refund it in full. Section 6 of the terms of service, Paid Plans And Billing, has the details.",
  },
  {
    q: "What Counts As A Submission?",
    a: "Each accepted form post counts as one, however many fields it has and however many recipients it goes to. Posts caught by the honeypot are dropped and don't count.",
  },
  {
    q: "Do Spam Submissions Count Towards My Limit?",
    a: "No. Spam goes to the spam folder, is never emailed or sent to an integration, and doesn't count towards your monthly limit. It is deleted after 7 days.",
  },
  {
    q: "Is The Limit Per Form Or Per Account?",
    a: "Per account. The 500 a month is shared by every form you own. Recipients are counted per form: Free allows 2 verified addresses on each, Pro 5 and Agency 20.",
  },
  {
    q: "Do I Need A Credit Card For The Free Plan?",
    a: "No. You sign in with an email link or Google, create a form and copy its access key. There is nothing to pay and no trial that runs out.",
  },
  {
    q: "Can I Move Between Hosted And Self-Hosted?",
    a: "Yes. Both run the same open-source code and accept the same form fields, so you move a form by changing its action URL. You can export stored submissions to CSV or JSON from the dashboard.",
  },
  {
    q: "Is Self-Hosting Really Free?",
    a: "We charge nothing for it. You pay Cloudflare directly: Email Sending and Queues need the Workers Paid plan, about $5 a month including 3,000 emails, then roughly $0.35 per 1,000 more.",
  },
];

export function faqJsonLd(items: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  };
}
