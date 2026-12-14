import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { DOC_SECTIONS } from "./components/docs/sections";

const docs = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/docs" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    section: z.enum(DOC_SECTIONS),
    order: z.number().int(),
    status: z.enum(["available", "coming-soon"]).default("available"),
    /** Optional short label for the sidebar and prev/next links; falls back to title. */
    navTitle: z.string().optional(),
    /** Optional <title> for search results (≤ 60 characters); falls back to "<title> | WebfreeForm Docs". */
    seoTitle: z.string().max(60).optional(),
    /** Last meaningful content change (YYYY-MM-DD). Shown as "Last updated", used for dateModified and sitemap lastmod. */
    updated: z.coerce.date().optional(),
  }),
});

/**
 * Blog posts: one MDX file per post in src/content/blog/<slug>.mdx; the file name is the URL (/blog/<slug>).
 * `title` is the H1 (Title Case, contains the post's keyword); the body starts with an intro paragraph and uses
 * ## / ### headings only. `draft: true` keeps a post out of every page, the feed and the sitemap.
 * `cover` is an image base path made by tools/optimise-image.mjs (…-800.webp / …-1600.webp), with `coverAlt`.
 */
const blog = defineCollection({
  loader: glob({ pattern: "**/*.mdx", base: "./src/content/blog" }),
  schema: z
    .object({
      title: z.string().min(10).max(90),
      description: z.string().min(70).max(155),
      seoTitle: z.string().max(60).optional(),
      pubDate: z.coerce.date(),
      updated: z.coerce.date().optional(),
      author: z.string().default("The WebfreeForm Team"),
      tags: z.array(z.string()).max(4).default([]),
      cover: z.string().startsWith("/images/").optional(),
      coverAlt: z.string().optional(),
      featured: z.boolean().default(false),
      draft: z.boolean().default(false),
    })
    .refine((d) => !d.cover || !!d.coverAlt, { message: "coverAlt is required when cover is set", path: ["coverAlt"] }),
});

export const collections = { docs, blog };
