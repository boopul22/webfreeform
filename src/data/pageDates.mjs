// @ts-check
/**
 * Last meaningful content change (YYYY-MM-DD) for the core site pages. Used for the sitemap <lastmod>
 * (astro.config.mjs) and for WebPage dateModified in structured data (src/lib/seo.ts).
 *
 * Bump a date by hand when you change what a page says; never set it to the build time. Docs pages use their
 * `updated:` frontmatter, /compare/* their REVIEWED constant, /legal/* their `updated` prop and /changelog its
 * newest entry, so they are not listed here.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const PAGE_UPDATED = Object.freeze({
  "/": "2026-12-13",
  "/pricing": "2026-12-13",
  "/features": "2026-12-13",
  "/alternatives": "2026-12-13",
  "/self-host": "2026-12-13",
  "/security": "2026-12-13",
  "/deliverability": "2026-12-13",
  "/about": "2026-12-13",
  "/contact": "2026-12-13",
  "/demo": "2026-12-13",
  "/docs": "2026-12-13",
});
