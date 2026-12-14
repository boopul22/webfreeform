/** RSS 2.0 feed of the changelog (/rss.xml). Prerendered from the same entries as /changelog. */
import type { APIRoute } from "astro";
import { SITE } from "../data/site";
import { entries } from "./_changelog";

export const prerender = true;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rfc822 = (date: string) => new Date(`${date}T00:00:00Z`).toUTCString();

export const GET: APIRoute = () => {
  const page = `${SITE.url}/changelog`;
  const items = entries
    .map((e) => {
      const link = `${page}#${e.id ?? e.date}`;
      const html = `<p>${esc(e.summary)}</p><ul>${e.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
      return `    <item>
      <title>${esc(e.version ? `${e.version}: ${e.title}` : e.title)}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${rfc822(e.date)}</pubDate>
      <description>${esc(html)}</description>
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>WebfreeForm changelog</title>
    <link>${page}</link>
    <atom:link href="${SITE.url}/rss.xml" rel="self" type="application/rss+xml" />
    <description>Release notes for WebfreeForm, the open-source form backend for static sites.</description>
    <language>en-gb</language>
    <lastBuildDate>${rfc822(entries[0]!.date)}</lastBuildDate>
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
};
