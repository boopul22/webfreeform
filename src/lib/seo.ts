/**
 * SEO helpers: title/description guards and JSON-LD builders. One entity graph for the whole site:
 *   #org (Organization) · #website (WebSite) · #app (SoftwareApplication)
 * Pages pass nodes to the layout's `jsonLd` prop; Base.astro wraps them in a single @graph, drops duplicate
 * @context keys and collapses every SoftwareApplication node into the one canonical #app entity.
 * GitHub (sameAs, codeRepository) appears only when SITE.githubPublic is true.
 */
import { PAGE_UPDATED } from "../data/pageDates.mjs";
import { plans } from "../data/plans";
import { SITE } from "../data/site";
import { DESCRIPTION_MAX, TITLE_MAX } from "./seo-config.mjs";

export type JsonLdNode = Record<string, unknown>;

export const ORG_ID = `${SITE.url}/#org`;
export const WEBSITE_ID = `${SITE.url}/#website`;
export const APP_ID = `${SITE.url}/#app`;

const abs = (path: string) => new URL(path, SITE.url).toString();

/** Warn at build time (shows in `astro build` output) without failing the build. */
function warn(msg: string) {
  if (typeof console !== "undefined") console.warn(`[seo] ${msg}`);
}

/**
 * Title guard. Keeps titles ≤ 60 characters: if a title is too long and ends with " | WebfreeForm" (or " | WebfreeForm
 * Docs"), the suffix is dropped. Anything still too long is kept as written and reported in the build log.
 */
export function guardTitle(title: string, path = ""): string {
  const t = title.trim();
  if (t.length <= TITLE_MAX) return t;
  const short = t.replace(/\s*\|\s*WebfreeForm( Docs)?$/, "");
  if (short !== t && short.length <= TITLE_MAX) return short;
  warn(`title is ${t.length} chars (max ${TITLE_MAX}) on ${path || "a page"}: "${t}"`);
  return t;
}

/** Description guard: ≤ 155 characters, cut at a word boundary if longer (reported in the build log). */
export function guardDescription(description: string, path = ""): string {
  const d = description.replace(/\s+/g, " ").trim();
  if (d.length <= DESCRIPTION_MAX) return d;
  warn(`description is ${d.length} chars (max ${DESCRIPTION_MAX}) on ${path || "a page"}`);
  const cut = d.slice(0, DESCRIPTION_MAX - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "")}…`;
}

export function organizationLd(): JsonLdNode {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE.name,
    url: SITE.home,
    logo: { "@type": "ImageObject", url: abs(SITE.logo), width: 512, height: 512 },
    image: abs(SITE.ogImage),
    // Only profiles that exist and are public.
    ...(SITE.githubPublic ? { sameAs: [SITE.github] } : {}),
    founder: {
      "@type": "Person",
      name: SITE.maker.name,
      url: SITE.maker.url,
      image: SITE.maker.image,
      sameAs: [SITE.maker.github, SITE.maker.instagram],
    },
  };
}

export function websiteLd(): JsonLdNode {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: SITE.name,
    url: SITE.home,
    inLanguage: "en",
    publisher: { "@id": ORG_ID },
  };
}

/** What the product does today (shipped features only; see /features and llms.txt). No ratings, no counts. */
const FEATURES = [
  "Form backend for any HTML form: one endpoint and a hidden access key",
  "Accepts HTML form posts, JSON and multipart requests",
  "Field names compatible with Web3Forms",
  "Email notifications only to recipients who confirmed their address",
  "Spam protection: honeypot, content filter and an AI spam check by default, plus your own spam rules",
  "Optional Cloudflare Turnstile, hCaptcha or reCAPTCHA v3 with your own keys",
  "Allowed-domains list and per-IP and per-key rate limits",
  "Dashboard inbox with search, filters, stars, archive, notes, lead tracking and per-form insights",
  "CSV and JSON export",
  "File uploads and an autoresponder",
  "Webhooks, Slack, Discord and Google Sheets integrations",
  "Email routing rules, a daily digest and custom HTML email templates",
  "Submissions REST API with an OpenAPI spec, and an MCP server for AI assistants",
  "Redirect to your own thank-you page",
  "Self-host on your own Cloudflare account",
];

/** One-line Offer descriptions for the plans that have a price. */
const OFFER_NOTES: Partial<Record<string, string>> = {
  free: "Hosted plan with every feature: 500 submissions a month, unlimited forms, up to 2 verified recipients per form.",
  selfhost: "Run the AGPL-3.0 source on your own Cloudflare account. No fee to WebfreeForm; Cloudflare bills you directly.",
};

/**
 * The one SoftwareApplication entity. Offers list only plans with a decided price (Free and Self-host are $0;
 * Pro and Agency have no price yet, so they are left out rather than shown as free).
 */
export function softwareApplicationLd(description?: string): JsonLdNode {
  return {
    "@type": "SoftwareApplication",
    "@id": APP_ID,
    name: SITE.name,
    url: SITE.home,
    description:
      description ??
      "Open-source form backend for static sites. Point an HTML form at WebfreeForm and verified recipients get every submission by email.",
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    softwareVersion: SITE.status.match(/\d+(\.\d+)+/)?.[0],
    image: abs(SITE.ogImage),
    license: SITE.licenseUrl,
    isAccessibleForFree: true,
    featureList: FEATURES,
    softwareHelp: { "@type": "CreativeWork", url: abs("/docs") },
    publisher: { "@id": ORG_ID },
    offers: plans
      .filter((p) => p.price.monthly !== null)
      .map((p) => ({
        "@type": "Offer",
        name: p.name,
        ...(OFFER_NOTES[p.id] ? { description: OFFER_NOTES[p.id] } : {}),
        price: String(p.price.monthly),
        priceCurrency: p.price.currency,
        url: abs(p.id === "selfhost" ? "/self-host" : "/pricing"),
      })),
  };
}

export interface Crumb {
  name: string;
  /** Site-relative path, e.g. "/docs". */
  path: string;
}

/** BreadcrumbList. Pass the trail without "Home"; it is added first. */
export function breadcrumbLd(trail: Crumb[]): JsonLdNode {
  const items = [{ name: "Home", path: "/" }, ...trail];
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(c.path) })),
  };
}

export function techArticleLd(opts: { title: string; description?: string; path: string; updated?: Date; section?: string }): JsonLdNode {
  return {
    "@type": "TechArticle",
    headline: opts.title,
    description: opts.description,
    url: abs(opts.path),
    mainEntityOfPage: abs(opts.path),
    image: abs(SITE.ogImage),
    inLanguage: "en",
    articleSection: opts.section,
    ...(opts.updated ? { dateModified: opts.updated.toISOString().slice(0, 10) } : {}),
    author: { "@id": ORG_ID },
    publisher: { "@id": ORG_ID },
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": APP_ID },
  };
}

/** BlogPosting for /blog/<slug>. Dates are YYYY-MM-DD; the publisher and author are the organisation. */
export function blogPostingLd(opts: {
  title: string;
  description: string;
  path: string;
  published: Date;
  updated?: Date;
  image?: string;
  tags?: string[];
  words?: number;
}): JsonLdNode {
  return {
    "@type": "BlogPosting",
    headline: opts.title,
    description: opts.description,
    url: abs(opts.path),
    mainEntityOfPage: abs(opts.path),
    image: abs(opts.image ?? SITE.ogImage),
    inLanguage: "en",
    datePublished: opts.published.toISOString().slice(0, 10),
    dateModified: (opts.updated ?? opts.published).toISOString().slice(0, 10),
    ...(opts.tags?.length ? { keywords: opts.tags.join(", ") } : {}),
    ...(opts.words ? { wordCount: opts.words } : {}),
    author: { "@id": ORG_ID },
    publisher: { "@id": ORG_ID },
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": APP_ID },
  };
}

export type WebPageType = "WebPage" | "AboutPage" | "ContactPage" | "CollectionPage";

/**
 * WebPage (or a subtype). `description` may be left out: Base.astro fills it from the page's meta description.
 * `updated` defaults to the page's entry in PAGE_UPDATED (src/data/pageDates.mjs).
 */
export function webPageLd(opts: {
  title: string;
  description?: string;
  path: string;
  updated?: Date;
  type?: WebPageType;
}): JsonLdNode {
  const dateModified = opts.updated ? opts.updated.toISOString().slice(0, 10) : PAGE_UPDATED[opts.path];
  return {
    "@type": opts.type ?? "WebPage",
    "@id": `${abs(opts.path)}#webpage`,
    name: opts.title,
    description: opts.description,
    url: abs(opts.path),
    inLanguage: "en",
    isPartOf: { "@id": WEBSITE_ID },
    ...(dateModified ? { dateModified } : {}),
  };
}

/** A single-level page: its WebPage node plus a "Home > <crumb>" breadcrumb. */
export function pageLd(opts: { title: string; path: string; crumb?: string; type?: WebPageType; description?: string }): JsonLdNode[] {
  return [
    webPageLd({ title: opts.title, path: opts.path, type: opts.type, description: opts.description }),
    breadcrumbLd([{ name: opts.crumb ?? opts.title, path: opts.path }]),
  ];
}

const PAGE_TYPES = new Set<unknown>(["WebPage", "AboutPage", "ContactPage", "CollectionPage"]);

export { faqJsonLd as faqPageLd } from "../data/faq";

/**
 * Builds the page's single JSON-LD document. Accepts nodes with or without "@context", nested arrays and
 * existing @graph documents. Every SoftwareApplication becomes the canonical #app node (one app, one URL), and
 * Organization/WebSite are added when `site` is true (the home page) or when a node references them. #app is
 * added when a node references it, and WebPage-type nodes without a description get `opts.description`.
 */
export function buildGraph(
  input: JsonLdNode | JsonLdNode[] | undefined,
  opts: { site?: boolean; description?: string } = {},
) {
  const flat: JsonLdNode[] = [];
  const add = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(add);
    const node = { ...(n as JsonLdNode) };
    if (Array.isArray(node["@graph"])) return (node["@graph"] as unknown[]).forEach(add);
    delete node["@context"];
    flat.push(node);
  };
  add(input);

  const nodes: JsonLdNode[] = [];
  let hasApp = false;
  for (const n of flat) {
    if (n["@type"] === "SoftwareApplication") {
      if (hasApp) continue;
      hasApp = true;
      nodes.push(softwareApplicationLd(typeof n.description === "string" ? n.description : undefined));
    } else if (n["@type"] === "Organization" || n["@type"] === "WebSite") {
      continue; // always the canonical versions below
    } else {
      if (opts.description && PAGE_TYPES.has(n["@type"]) && !n.description) n.description = opts.description;
      nodes.push(n);
    }
  }
  // A node that points at #app (TechArticle.about, SoftwareSourceCode.targetProduct) needs #app in the same graph.
  if (!hasApp && JSON.stringify(nodes).includes(`"${APP_ID}"`)) {
    hasApp = true;
    nodes.push(softwareApplicationLd());
  }
  const references = JSON.stringify(nodes);
  if (opts.site || references.includes(ORG_ID) || references.includes(WEBSITE_ID) || hasApp) {
    nodes.unshift(organizationLd(), websiteLd());
  }
  if (nodes.length === 0) return undefined;
  return { "@context": "https://schema.org", "@graph": nodes };
}
