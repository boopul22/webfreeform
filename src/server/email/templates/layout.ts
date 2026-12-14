/** Shared pieces for transactional emails: always a text part, minimal HTML, every value escaped, no images. */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** Wrap paragraphs and one call-to-action button into a plain, image-free HTML email. */
export function htmlEmail(opts: {
  appName: string;
  paragraphs: string[];
  /** Optional code block (escaped, monospace) shown after the paragraphs, e.g. a form snippet to paste. */
  code?: string;
  /** Optional paragraphs between the code block and the button. */
  after?: string[];
  cta: { label: string; url: string };
  footer: string[];
}) {
  const p = (s: string) => `<p style="margin:0 0 16px">${esc(s)}</p>`;
  const code = opts.code
    ? `<pre style="margin:0 0 16px;padding:12px 14px;background:#f3f2ee;border-radius:8px;font-family:ui-monospace,Menlo,Consolas,monospace;` +
      `font-size:13px;line-height:1.45;white-space:pre-wrap;overflow-wrap:break-word">${esc(opts.code)}</pre>`
    : "";
  return (
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.5;color:#16150f;max-width:520px">` +
    `<p style="margin:0 0 20px;font-weight:700;font-size:17px">${esc(opts.appName)}</p>` +
    opts.paragraphs.map(p).join("") +
    code +
    (opts.after ?? []).map(p).join("") +
    `<p style="margin:24px 0"><a href="${esc(opts.cta.url)}" style="display:inline-block;background:#1a7256;color:#ffffff;` +
    `text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${esc(opts.cta.label)}</a></p>` +
    `<p style="margin:0 0 16px;font-size:13px;color:#57544c">If the button does not work, copy this link into your browser:<br>` +
    `<span style="word-break:break-all">${esc(opts.cta.url)}</span></p>` +
    opts.footer.map((f) => `<p style="margin:0 0 8px;font-size:12px;color:#737067">${esc(f)}</p>`).join("") +
    `</div>`
  );
}
