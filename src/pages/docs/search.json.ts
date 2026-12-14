/**
 * Docs search index, built at deploy time: one record per page with its headings, so the ⌘K palette can jump
 * straight to a section. Small (a few KB), fetched only when the palette first opens.
 */
import type { APIRoute } from "astro";
import { render } from "astro:content";
import { docHref, getOrderedDocs } from "../../components/docs/nav";
import { titleCase } from "../../components/docs/sections";

export const prerender = true;

export const GET: APIRoute = async () => {
  const docs = await getOrderedDocs();
  const records = await Promise.all(
    docs.map(async (d) => {
      const { headings } = await render(d);
      return {
        t: d.data.title,
        d: d.data.description,
        s: titleCase(d.data.section),
        u: docHref(d.id),
        h: headings.filter((h) => h.depth === 2 || h.depth === 3).map((h) => [h.text, h.slug]),
      };
    }),
  );
  return new Response(JSON.stringify(records), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
};
