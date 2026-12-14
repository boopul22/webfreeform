/**
 * Tiny self-contained HTML pages the Worker renders itself (no Astro): the unsubscribe confirmation and the
 * "monthly limit reached" page for plain HTML form posts. No scripts, no external assets, every value escaped.
 */
export const escHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Strict CSP for these pages: inline styles only, forms may post back to this origin, never framed. */
export const SIMPLE_PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

/** `bodyHtml` must already be escaped markup. */
export function simplePage(opts: { title: string; heading: string; bodyHtml: string; appName: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escHtml(opts.title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font: 16px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; background: #f6f5f1; color: #16150f; }
  main { max-width: 32rem; margin: 12vh auto; padding: 2rem; background: #fff; border: 1px solid #e3e1da; border-radius: 14px; }
  .brand { margin: 0 0 1.25rem; font-weight: 700; font-size: 1.05rem; }
  h1 { margin: 0 0 .75rem; font-size: 1.4rem; line-height: 1.25; }
  p { margin: 0 0 1rem; color: #3b3a33; }
  button { font: inherit; font-weight: 600; color: #fff; background: #1a7256; border: 0; border-radius: 10px; padding: .7rem 1.2rem; cursor: pointer; }
  button:focus-visible, a:focus-visible { outline: 3px solid #7cc4a9; outline-offset: 2px; }
  a { color: #1a7256; }
  .muted { font-size: .875rem; color: #6b685f; }
  @media (prefers-color-scheme: dark) {
    body { background: #111110; color: #f1efe8; }
    main { background: #1b1a18; border-color: #2e2c28; }
    p { color: #d6d3ca; }
    .muted { color: #a19d93; }
    a { color: #7cc4a9; }
  }
</style>
</head>
<body>
<main>
<p class="brand">${escHtml(opts.appName)}</p>
<h1>${escHtml(opts.heading)}</h1>
${opts.bodyHtml}
</main>
</body>
</html>`;
}

/** An HTML Response with the strict page headers. */
export function htmlResponse(html: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": SIMPLE_PAGE_CSP,
      "X-Frame-Options": "DENY",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      ...extra,
    },
  });
}
