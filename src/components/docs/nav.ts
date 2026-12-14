import { getCollection, type CollectionEntry } from "astro:content";
import { DOC_SECTIONS, type DocSection } from "./sections";

export type DocEntry = CollectionEntry<"docs">;

export interface NavGroup {
  section: DocSection;
  items: DocEntry[];
}

/** All docs entries in reading order: by section, then by `order`, then by title. */
export async function getOrderedDocs(): Promise<DocEntry[]> {
  const all = await getCollection("docs");
  return all.sort((a, b) => {
    const s = DOC_SECTIONS.indexOf(a.data.section) - DOC_SECTIONS.indexOf(b.data.section);
    if (s !== 0) return s;
    if (a.data.order !== b.data.order) return a.data.order - b.data.order;
    return a.data.title.localeCompare(b.data.title);
  });
}

export async function getDocsNav(): Promise<NavGroup[]> {
  const ordered = await getOrderedDocs();
  return DOC_SECTIONS.map((section) => ({
    section,
    items: ordered.filter((d) => d.data.section === section),
  })).filter((g) => g.items.length > 0);
}

export const docHref = (id: string) => `/docs/${id}`;
