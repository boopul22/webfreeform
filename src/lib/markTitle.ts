/**
 * Home-page heading style for every page (owner, 13 Dec 2026: "inner pages should look like the home page"):
 * the closing phrase of a heading is set in lime. Mark after the last ", ", "? " or ": "; with no break, mark the
 * last half of the words (1 to 4 of them). Returns [lead, mark]; lead keeps its trailing space.
 */
export function markTitle(title: string): [string, string] {
  const t = title.trim();
  const breaks = [", ", "? ", ": "].map((s) => t.lastIndexOf(s)).filter((i) => i > 0);
  if (breaks.length) {
    const i = Math.max(...breaks) + 2;
    if (t.slice(i).trim().split(/\s+/).length >= 1 && i < t.length) return [t.slice(0, i), t.slice(i)];
  }
  const words = t.split(/\s+/);
  if (words.length < 2) return ["", t];
  const n = Math.min(4, Math.max(1, Math.floor(words.length / 2)));
  return [words.slice(0, -n).join(" ") + " ", words.slice(-n).join(" ")];
}
