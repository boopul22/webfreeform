/**
 * /llms-full.txt: every docs page as Markdown in one file (title, URL, description, body), in sidebar order.
 * Linked from /llms.txt and the docs "Copy page" menu. Single pages: /docs/<slug>.md.
 */
import type { APIRoute } from "astro";
import { docHref, getOrderedDocs } from "../components/docs/nav";
import { SITE } from "../data/site";

export const prerender = true;

export const GET: APIRoute = async () => {
  const docs = await getOrderedDocs();
  const pages = docs.map((d) => {
    const { title, description, status, section } = d.data;
    const soon = status === "coming-soon" ? "\nStatus: coming soon (not built yet)" : "";
    return `# ${title}\n\nURL: ${SITE.url}${docHref(d.id)}\nSection: ${section}${soon}\n\n> ${description}\n\n${(d.body ?? "").trim()}\n`;
  });
  const intro = `# WebfreeForm Docs\n\n> Every page of the WebfreeForm documentation (${SITE.url}/docs) as Markdown. WebfreeForm is an open-source form backend for static sites (AGPL-3.0). Summary and links: ${SITE.url}/llms.txt\n`;
  return new Response([intro, ...pages].join("\n---\n\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
