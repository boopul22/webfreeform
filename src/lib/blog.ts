/**
 * Blog helpers: published posts (drafts left out everywhere), tag slugs and reading time.
 * Posts live in src/content/blog/<slug>.mdx (schema: src/content.config.ts).
 */
import { getCollection, type CollectionEntry } from "astro:content";

export type Post = CollectionEntry<"blog">;

export const BLOG_PAGE_SIZE = 12;
/** A tag page is indexed (and listed in the sitemap) once it has this many posts. Same number in astro.config.mjs. */
export const BLOG_TAG_MIN_POSTS = 3;

/** Published posts, newest first. */
export async function getPosts(): Promise<Post[]> {
  const all = await getCollection("blog", (p) => !p.data.draft);
  return all.sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());
}

export const postHref = (p: Post) => `/blog/${p.id}`;

export const tagSlug = (tag: string) =>
  tag
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
export const tagHref = (tag: string) => `/blog/tag/${tagSlug(tag)}`;

/** Every tag with its posts, most used first. */
export function tagIndex(posts: Post[]): { tag: string; slug: string; posts: Post[] }[] {
  const map = new Map<string, { tag: string; slug: string; posts: Post[] }>();
  for (const p of posts)
    for (const tag of p.data.tags) {
      const slug = tagSlug(tag);
      if (!map.has(slug)) map.set(slug, { tag, slug, posts: [] });
      map.get(slug)!.posts.push(p);
    }
  return [...map.values()].sort((a, b) => b.posts.length - a.posts.length || a.tag.localeCompare(b.tag));
}

/** Minutes to read at 220 words a minute, from the raw MDX body (code and tags count lightly). */
export function readingMinutes(body = ""): number {
  const words = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export const formatDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Up to `n` other posts sharing a tag with `post`, then the newest others. */
export function relatedPosts(post: Post, posts: Post[], n = 3): Post[] {
  const others = posts.filter((p) => p.id !== post.id);
  const shared = others.filter((p) => p.data.tags.some((t) => post.data.tags.includes(t)));
  return [...shared, ...others.filter((p) => !shared.includes(p))].slice(0, n);
}

/** Plain text for schema: drops Markdown links, code ticks, emphasis and JSX lines, keeps the words. */
function mdToText(md: string): string {
  return md
    .split("\n")
    .filter((l) => !/^\s*<\/?[A-Z]/.test(l))
    .join("\n")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|\W)[*_](\S.*?)[*_](?=\W|$)/g, "$1$2")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\n{2,}/g, "\n\n")
    .trim();
}

export const BLOG_FAQ_MIN = 3;

/**
 * Every post ends with an "## … FAQ" section of "### Question" headings (owner, 13 Dec 2026). This reads it
 * from the MDX source, so the FAQPage schema always matches what readers see, and stops the build when a post
 * has no FAQ or fewer than BLOG_FAQ_MIN questions.
 */
export function postFaq(post: Post): { q: string; a: string }[] {
  const body = post.body ?? "";
  const start = body.search(/^## .*\bFAQ\b.*$/m);
  if (start < 0) throw new Error(`Blog post "${post.id}" has no "## … FAQ" section. Every post needs one (see docs/content/BLOG.md).`);
  const rest = body.slice(start).split("\n").slice(1).join("\n");
  const section = rest.split(/^## /m)[0];
  const items = section
    .split(/^### /m)
    .slice(1)
    .map((chunk) => {
      const [q, ...a] = chunk.split("\n");
      return { q: q.trim(), a: mdToText(a.join("\n")) };
    })
    .filter((i) => i.q && i.a);
  if (items.length < BLOG_FAQ_MIN)
    throw new Error(`Blog post "${post.id}" has ${items.length} FAQ questions; it needs at least ${BLOG_FAQ_MIN}.`);
  return items;
}
