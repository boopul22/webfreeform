// @ts-check
/**
 * SEO settings shared by astro.config.mjs (sitemap) and src/layouts/Base.astro (robots meta).
 * Plain JS so the Astro config can import it.
 */

/** Paths that are never indexed and never listed in the sitemap. */
export const NOINDEX_PATTERN = /^\/(app|admin|api|dev|login|auth|thanks|report|404|u)(\/|$)/;

/** True when the path must carry `noindex`. */
export const isNoindexPath = (/** @type {string} */ pathname) => NOINDEX_PATTERN.test(pathname);

/**
 * Whether this build may be indexed by search engines.
 * Official build (WFF_SITE_HOST unset or "webfreeform.com"): yes.
 * Self-hosted copies (any other WFF_SITE_HOST): no, unless WFF_SITE_INDEXABLE=true is set at build time.
 * WFF_SITE_INDEXABLE=false forces noindex everywhere (staging).
 */
export function siteIndexable(env = process.env) {
  const flag = env.WFF_SITE_INDEXABLE;
  if (flag === "true") return true;
  if (flag === "false") return false;
  return (env.WFF_SITE_HOST ?? "webfreeform.com") === "webfreeform.com";
}

/** Recommended maximum lengths (characters) before Google truncates. */
export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 155;
