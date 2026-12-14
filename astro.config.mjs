import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import sitemap from "@astrojs/sitemap";
import mdx from "@astrojs/mdx";
import { isNoindexPath, siteIndexable } from "./src/lib/seo-config.mjs";
import { PAGE_UPDATED } from "./src/data/pageDates.mjs";

/** Self-hosted copies (WFF_SITE_HOST ≠ webfreeform.com) are noindex and get an empty sitemap unless WFF_SITE_INDEXABLE=true. */
const indexable = siteIndexable();

/**
 * Real content dates for the sitemap (never the build time): the PAGE_UPDATED map for the core pages
 * (src/data/pageDates.mjs; bump a date there when you change a page), docs `updated:` frontmatter, the `REVIEWED`
 * constant on /compare/* pages, the legal pages' `updated` prop and the newest changelog entry.
 * Pages without a date get no <lastmod>.
 */
function contentDates() {
  /** @type {Map<string, string>} */
  const dates = new Map(Object.entries(PAGE_UPDATED));
  const walk = (dir) =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  try {
    const base = "src/content/docs";
    for (const file of walk(base).filter((f) => f.endsWith(".md"))) {
      const m = readFileSync(file, "utf8").match(/^---[\s\S]*?^updated:\s*["']?(\d{4}-\d{2}-\d{2})/m);
      if (m) dates.set(`/docs/${relative(base, file).replace(/\.md$/, "")}`, m[1]);
    }
    for (const file of walk("src/pages/compare").filter((f) => f.endsWith(".astro"))) {
      const m = readFileSync(file, "utf8").match(/REVIEWED\s*=\s*["'](\d{4}-\d{2}-\d{2})/);
      if (m) dates.set(`/compare/${relative("src/pages/compare", file).replace(/\.astro$/, "")}`, m[1]);
    }
    for (const file of walk("src/pages/legal").filter((f) => f.endsWith(".astro"))) {
      const m = readFileSync(file, "utf8").match(/updated=["'](\d{4}-\d{2}-\d{2})/);
      if (m) dates.set(`/legal/${relative("src/pages/legal", file).replace(/\.astro$/, "")}`, m[1]);
    }
    // Blog: each post's `updated` (or `pubDate`); /blog gets the newest. Drafts never get a page, so they are skipped.
    let newest = "";
    for (const file of walk("src/content/blog").filter((f) => f.endsWith(".mdx"))) {
      const fm = readFileSync(file, "utf8").match(/^---([\s\S]*?)^---/m)?.[1] ?? "";
      if (/^draft:\s*true/m.test(fm)) continue;
      const d = (fm.match(/^updated:\s*["']?(\d{4}-\d{2}-\d{2})/m) ?? fm.match(/^pubDate:\s*["']?(\d{4}-\d{2}-\d{2})/m))?.[1];
      if (!d) continue;
      dates.set(`/blog/${relative("src/content/blog", file).replace(/\.mdx$/, "")}`, d);
      if (d > newest) newest = d;
    }
    if (newest) dates.set("/blog", newest);
    const log = readFileSync("src/pages/_changelog.ts", "utf8").match(/date:\s*["'](\d{4}-\d{2}-\d{2})/);
    if (log) dates.set("/changelog", log[1]);
  } catch {
    // Missing folders just mean no dates.
  }
  return dates;
}
const lastmod = contentDates();

/**
 * Blog tag pages with fewer than BLOG_TAG_MIN_POSTS published posts are thin: they stay out of the sitemap and
 * carry noindex (src/pages/blog/tag/[tag].astro uses the same number from src/lib/blog.ts).
 */
const BLOG_TAG_MIN_POSTS = 3;
function thinTagPaths() {
  const counts = new Map();
  try {
    for (const f of readdirSync("src/content/blog").filter((f) => f.endsWith(".mdx"))) {
      const fm = readFileSync(join("src/content/blog", f), "utf8").match(/^---([\s\S]*?)^---/m)?.[1] ?? "";
      if (/^draft:\s*true/m.test(fm)) continue;
      const tags = fm.match(/^tags:\s*\[(.*)\]/m)?.[1] ?? "";
      for (const t of tags.split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean)) {
        const slug = t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        counts.set(slug, (counts.get(slug) ?? 0) + 1);
      }
    }
  } catch {
    // No blog folder yet.
  }
  return new Set([...counts].filter(([, n]) => n < BLOG_TAG_MIN_POSTS).map(([slug]) => `/blog/tag/${slug}`));
}
const thinTags = thinTagPaths();


export default defineConfig({
  site: "https://webfreeform.com",
  output: "server",
  // Reuse CACHE for Astro's session driver instead of provisioning a second, unused KV namespace (SESSION).
  adapter: cloudflare({ sessionKVBindingName: "CACHE" }),
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => {
        const path = new URL(page).pathname.replace(/\/$/, "") || "/";
        return indexable && !isNoindexPath(path) && !thinTags.has(path);
      },
      serialize(item) {
        const path = new URL(item.url).pathname.replace(/\/$/, "") || "/";
        const date = lastmod.get(path);
        return date ? { ...item, lastmod: date } : item;
      },
    }),
  ],
  // URLs never end in a slash. Production 301s "/page/" → "/page" in src/worker.ts (backend-owned).
  trailingSlash: "never",
  // host: true listens on every interface, so devices on the same Wi-Fi can open the dev site.
  server: { host: true, port: 4321 },
  vite: {
    // Let CORS preflights for /submit reach the Worker (Hono's cors) in dev, as in production. Vite's own CORS
    // middleware would otherwise answer OPTIONS itself and only for localhost origins.
    server: { cors: false },
    // Read by src/layouts/Base.astro for the robots meta.
    define: { __WFF_SITE_INDEXABLE__: JSON.stringify(indexable) },
  },
});
