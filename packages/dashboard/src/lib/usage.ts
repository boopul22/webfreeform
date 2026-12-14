import type { BadgeVariant } from "../components/ui/badge";

/** Monthly limit state, colour-coded: brand lime under 70%, amber 70-89%, red from 90%. */
export function usageState(used: number, limit: number | null | undefined) {
  if (!limit) return { pct: 0, tone: "info" as BadgeVariant, bar: "bg-mist", label: "No limit" };
  const pct = Math.min(100, Math.round((used / limit) * 100));
  if (used >= limit) return { pct, tone: "danger" as BadgeVariant, bar: "bg-soft-red", label: "Limit reached" };
  if (pct >= 90) return { pct, tone: "danger" as BadgeVariant, bar: "bg-soft-red", label: "Almost used" };
  if (pct >= 70) return { pct, tone: "warning" as BadgeVariant, bar: "bg-soft-amber", label: "Nearing limit" };
  return { pct, tone: "success" as BadgeVariant, bar: "bg-soft-lime-dim", label: "Within limit" };
}
