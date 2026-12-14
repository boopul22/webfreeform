import type { Env } from "../env";
import type { ContextRow } from "../email/templates/notification";

/**
 * W1-E: the optional "Context" block of a notification (where the submission came from) and test-send detection.
 * Everything here is visitor-controlled text: it is only ever shown as escaped text, never as a link.
 */

/** Keys of submissions.source_meta (when that column exists) shown in the context block, in this order. */
const META_KEYS: readonly (readonly [string, string])[] = [
  ["page_url", "Page"],
  ["page", "Page"],
  ["url", "Page"],
  ["referrer", "Referrer"],
  ["referer", "Referrer"],
  ["utm_source", "UTM source"],
  ["utm_medium", "UTM medium"],
  ["utm_campaign", "UTM campaign"],
  ["utm_term", "UTM term"],
  ["utm_content", "UTM content"],
];

/**
 * Context rows: the site the form was sent from (submissions.site_url, the Origin or Referer header), plus page,
 * referrer and UTM values from source_meta when present. Duplicate labels keep the first value.
 */
export function contextRows(siteUrl: string | null | undefined, sourceMeta: Record<string, unknown> | null): ContextRow[] {
  const rows: ContextRow[] = [];
  const add = (label: string, value: unknown) => {
    if (typeof value !== "string" || !value.trim() || rows.some((r) => r.label === label)) return;
    rows.push({ label, value });
  };
  if (sourceMeta) for (const [key, label] of META_KEYS) add(label, sourceMeta[key]);
  if (siteUrl && !rows.some((r) => r.label === "Page")) add("Sent from", siteUrl);
  return rows;
}

/**
 * submissions.source_meta, read defensively: the column belongs to another feature and may not exist yet. Any
 * error, a missing column or a value that is not a JSON object gives null.
 */
export async function readSourceMeta(env: Env, submissionId: string): Promise<Record<string, unknown> | null> {
  try {
    const row = await env.DB.prepare(`SELECT source_meta FROM submissions WHERE id = ?1`).bind(submissionId).first<{ source_meta: unknown }>();
    if (!row || typeof row.source_meta !== "string" || row.source_meta.length > 8_000) return null;
    const v = JSON.parse(row.source_meta) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * True when the submission was posted from our own dashboard (its "Send test submission" button). Anyone can send
 * that Origin header from a script, so this only adds "[Test] " to the subject, which a submitter could already
 * write into the `subject` field themselves.
 */
export function isDashboardTest(siteUrl: string | null | undefined, dashboardOrigin: string | null): boolean {
  const site = originOf(siteUrl);
  return !!site && site === originOf(dashboardOrigin);
}

/** Scheme, host and port (so localhost:4322 is not localhost:5173), or null. */
function originOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin.toLowerCase() : null;
  } catch {
    return null;
  }
}
