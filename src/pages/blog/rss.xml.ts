/**
 * RSS 2.0 feed of published posts (newest 30), linked from every page's <head>. Built by hand: no dependency.
 */
import type { APIRoute } from "astro";
import { getPosts, postHref } from "../../lib/blog";
import { SITE } from "../../data/site";

export const prerender = true;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const GET: APIRoute = async () => {
  const posts = (await getPosts()).slice(0, 30);
  const items = posts
    .map((p) => {
      const url = new URL(postHref(p), SITE.url).toString();
      return `    <item>
      <title>${esc(p.data.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <description>${esc(p.data.description)}</description>
      <pubDate>${p.data.pubDate.toUTCString()}</pubDate>
${p.data.tags.map((t) => `      <category>${esc(t)}</category>`).join("\n")}
    </item>`;
    })
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>WebfreeForm Blog</title>
    <link>${SITE.url}/blog</link>
    <description>Guides on contact forms for static sites, form spam, email delivery and self-hosting.</description>
    <language>en-gb</language>
    <atom:link href="${SITE.url}/blog/rss.xml" rel="self" type="application/rss+xml" />
${posts[0] ? `    <lastBuildDate>${(posts[0].data.updated ?? posts[0].data.pubDate).toUTCString()}</lastBuildDate>\n` : ""}${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
};
