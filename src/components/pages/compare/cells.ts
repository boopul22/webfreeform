import type { CellObj } from "../../marketing/ComparisonTable.astro";
import { CRITERIA, US, type Competitor, type CriterionId } from "./data";

/** Turn a sourced fact ("Yes, AGPL-3.0", "Not documented", "Coming soon", free text) into a table cell. */
export function factCell(value: string, source?: string): CellObj {
  const v = value.trim();
  if (/^coming soon$/i.test(v)) return { mark: "soon", sr: v };
  if (/^not documented$/i.test(v)) return { mark: null, source, sr: v };
  const yes = v.match(/^yes\b[,.:;]?\s*(.*)$/i);
  if (yes) return { mark: true, text: yes[1] ? yes[1][0].toUpperCase() + yes[1].slice(1) : undefined, source, sr: v };
  const no = v.match(/^no\b[,.:;]?\s*(.*)$/i);
  if (no) return { mark: false, text: no[1] ? no[1][0].toUpperCase() + no[1].slice(1) : undefined, source, sr: v };
  return { text: v, source, sr: v };
}

/** Free monthly submissions as a header figure: "250 submissions a month, ..." -> "250". */
export const freeFigure = (freeTier: string) => freeTier.match(/^([\d,]+)\s+submissions/i)?.[1];

/** Row label with every word capitalised (owner rule for subheadings). */
export const criterionLabel = (id: CriterionId) =>
  (CRITERIA.find((c) => c.id === id)?.label ?? id).replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

/** Criteria grouped the same way everywhere a full comparison is shown. */
export const CRITERIA_GROUPS: { title: string; ids: CriterionId[] }[] = [
  { title: "Free Plan", ids: ["freeTier", "retention", "captcha", "allowedDomains"] },
  { title: "Price And Ownership", ids: ["paidEntry", "openSource", "selfHost", "hosting", "host"] },
  { title: "Developer Features", ids: ["json", "uploads", "integrations", "sheets", "api"] },
];

/** Groups of rows comparing us with one or more competitors, facts sourced per cell. */
export function compareGroups(competitors: Competitor[], groups = CRITERIA_GROUPS) {
  return groups.map((g) => ({
    title: g.title,
    rows: g.ids.map((id) => ({
      label: criterionLabel(id),
      cells: [factCell(US[id]), ...competitors.map((c) => factCell(c.facts[id].value, c.facts[id].source))],
    })),
  }));
}
