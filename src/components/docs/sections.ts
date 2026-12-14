import { githubUrl } from "../../data/site";

/** Docs section names, in sidebar order. Shared by the content schema and the docs layout. */
export const DOC_SECTIONS = [
  "Getting started",
  "Building forms",
  "Framework guides",
  "Features",
  "Reference",
  "Self-hosting",
  "Help",
] as const;

export type DocSection = (typeof DOC_SECTIONS)[number];

/** Repository links; undefined while the repo is private (SITE.githubPublic), so "Edit on GitHub" links hide. */
export const GITHUB_REPO: string | undefined = githubUrl();
export const GITHUB_EDIT_BASE: string | undefined = githubUrl("/edit/main/src/content/docs");

/**
 * Docs tabs (Deepgram-style second header row). Each tab owns some sections; the sidebar shows only the current
 * tab's sections. "home" is the docs landing page and shows every section.
 */
export interface DocTab {
  id: string;
  label: string;
  icon: "home" | "book" | "code" | "braces" | "cloud" | "info";
  sections: readonly DocSection[];
}
export const DOC_TABS: readonly DocTab[] = [
  { id: "home", label: "Home", icon: "home", sections: DOC_SECTIONS },
  { id: "guides", label: "Guides", icon: "book", sections: ["Getting started", "Building forms", "Features"] },
  { id: "frameworks", label: "Frameworks", icon: "code", sections: ["Framework guides"] },
  { id: "reference", label: "API Reference", icon: "braces", sections: ["Reference"] },
  { id: "self-hosting", label: "Self-Hosting", icon: "cloud", sections: ["Self-hosting"] },
  { id: "help", label: "Help", icon: "info", sections: ["Help"] },
];
export const tabForSection = (section?: string): DocTab =>
  DOC_TABS.find((t) => t.id !== "home" && t.sections.includes(section as DocSection)) ?? DOC_TABS[0];

/** Section names are stored in sentence case (the content schema checks them); headings show every word capitalised. */
export const titleCase = (t: string) => t.replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
