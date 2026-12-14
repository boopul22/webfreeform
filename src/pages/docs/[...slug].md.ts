/**
 * /docs/<slug>.md: the raw Markdown of one docs page, with a title, URL and description header, for AI tools and
 * anyone who wants the source text. Prerendered; the HTML page stays at /docs/<slug> ([...slug].astro).
 */
import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection, type CollectionEntry } from "astro:content";
import { docHref } from "../../components/docs/nav";
import { SITE } from "../../data/site";

export const prerender = true;

export const getStaticPaths = (async () => {
  const entries = await getCollection("docs");
  return entries.map((entry) => ({ params: { slug: entry.id }, props: { entry } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const { entry } = props as { entry: CollectionEntry<"docs"> };
  const { title, description, status, updated } = entry.data;
  const header = [
    `# ${title}`,
    "",
    `> ${description}`,
    "",
    `URL: ${SITE.url}${docHref(entry.id)}`,
    ...(updated ? [`Last updated: ${updated.toISOString().slice(0, 10)}`] : []),
    ...(status === "coming-soon" ? ["Status: coming soon (not built yet)"] : []),
  ].join("\n");
  return new Response(`${header}\n\n${(entry.body ?? "").trim()}\n`, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
