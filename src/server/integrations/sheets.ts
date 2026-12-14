import type { Env } from "../env";
import { dropAccessToken, getAccessToken, GoogleAuthRevoked } from "./google-oauth";
import { sanitiseText, sendRequest, type OutboundResult } from "./outbound";
import type { DeliveryPayload, SendOutcome, SheetsConfig } from "./store";

/**
 * Google Sheets delivery (D7, R-OUT-6). Only sheets.googleapis.com is called. First write adds a bold, frozen
 * header row (the chosen extra columns, then one column per field, or one "Submission" cell in summary layout);
 * a new field later adds a column at the end of the header. Rows are
 * appended with valueInputOption=RAW, and any value that starts with a formula character gets a ' prefix, so
 * nothing a visitor types runs as a formula in Sheets or in a CSV export of the sheet.
 */

const API = "https://sheets.googleapis.com/v4/spreadsheets";
export const TIMESTAMP_HEADER = "Timestamp";
export const SUBMISSION_ID_HEADER = "Submission ID";
export const FORM_HEADER = "Form";
export const SUMMARY_HEADER = "Submission";
export const FILES_HEADER = "Files";
const CELL_MAX = 50_000;

/** How rows look. Stored in the integration's sealed config; missing values mean the defaults. */
export type SheetsLayout = "columns" | "summary";
export interface SheetsFormat {
  /** columns: one column per field (default). summary: every field as "Name: value" lines in one cell. */
  layout: SheetsLayout;
  timestamp: boolean;
  submissionId: boolean;
  formName: boolean;
}
export const DEFAULT_SHEETS_FORMAT: SheetsFormat = { layout: "columns", timestamp: true, submissionId: false, formName: false };

export function sheetsFormat(cfg: Partial<SheetsFormat> | null | undefined): SheetsFormat {
  return {
    layout: cfg?.layout === "summary" ? "summary" : "columns",
    timestamp: cfg?.timestamp ?? DEFAULT_SHEETS_FORMAT.timestamp,
    submissionId: cfg?.submissionId ?? DEFAULT_SHEETS_FORMAT.submissionId,
    formName: cfg?.formName ?? DEFAULT_SHEETS_FORMAT.formName,
  };
}

/** Non-secret summary for the dashboard (config_public). */
export function formatDisplay(f: SheetsFormat): Record<string, string> {
  const extras = [f.timestamp && "timestamp", f.submissionId && "submissionId", f.formName && "formName"].filter(Boolean).join(",");
  return { layout: f.layout, extras };
}

/** 2026-12-13 10:00:00 UTC: readable in a cell and still sorts as text. */
export function sheetTime(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

/** Formula guard: = + - @ (and tab / CR, which some apps strip) at the start become text. */
export function sheetCell(v: string): string {
  const s = v.length > CELL_MAX ? v.slice(0, CELL_MAX) : v;
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export const quoteSheet = (name: string) => `'${name.replace(/'/g, "''")}'`;

/** 1 -> A, 26 -> Z, 27 -> AA. */
export function columnLetter(n: number): string {
  let s = "";
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

/** The columns this submission needs, in order: the chosen extra columns, then the fields (or one summary cell). */
export function wantedColumns(fieldNames: string[], format: SheetsFormat = DEFAULT_SHEETS_FORMAT, hasFiles = false): string[] {
  const extras = [format.timestamp && TIMESTAMP_HEADER, format.submissionId && SUBMISSION_ID_HEADER, format.formName && FORM_HEADER].filter(
    (x): x is string => !!x,
  );
  const body = format.layout === "summary" ? [SUMMARY_HEADER] : fieldNames.map(sheetCell);
  return [...extras, ...body, ...(hasFiles ? [FILES_HEADER] : [])];
}

/**
 * Header after this submission, and the cells to add to it (empty when nothing changes). An empty sheet gets the
 * full header; after that a new column only ever goes at the end, so the owner's own columns, order and formulas
 * to the right of ours are never moved.
 */
export function planHeader(existing: string[], wanted: string[]): { header: string[]; add: string[]; startColumn: number } {
  const header = existing.map((h) => String(h ?? ""));
  const uniq = [...new Set(wanted)];
  if (header.every((h) => h === "")) return { header: uniq, add: uniq, startColumn: 1 };
  const missing = uniq.filter((n) => !header.includes(n));
  return { header: [...header, ...missing], add: missing, startColumn: header.length + 1 };
}

export function rowFor(header: string[], p: DeliveryPayload, format: SheetsFormat = DEFAULT_SHEETS_FORMAT): string[] {
  const byCell = new Map(Object.entries(p.fields).map(([k, v]) => [sheetCell(k), v]));
  const files = p.attachments.map((a) => `${a.filename}: ${a.downloadUrl}`).join("\n");
  const summary = Object.entries(p.fields)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  return header.map((h) => {
    // A form field with the same name as one of our columns wins only when that column is switched off.
    if (h === TIMESTAMP_HEADER && format.timestamp) return sheetTime(p.submittedAt);
    if (h === SUBMISSION_ID_HEADER && format.submissionId) return p.submissionId;
    if (h === FORM_HEADER && format.formName) return sheetCell(p.formName);
    if (h === SUMMARY_HEADER && format.layout === "summary") return sheetCell(summary);
    if (h === FILES_HEADER && files) return sheetCell(files);
    if (format.layout === "summary") return "";
    const v = byCell.get(h);
    return v !== undefined ? sheetCell(v) : "";
  });
}

type Fetch = typeof fetch;

class SheetsCaller {
  constructor(
    private env: Env,
    private integrationId: string,
    private cfg: SheetsConfig,
    private fetcher: Fetch,
  ) {}
  private token: string | null = null;
  async call(method: "GET" | "PUT" | "POST", url: string, body?: unknown): Promise<OutboundResult> {
    this.token ??= await getAccessToken(this.env, this.integrationId, this.cfg.refreshToken, this.fetcher);
    const send = (t: string) =>
      sendRequest(
        url,
        { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", Accept: "application/json" } },
        this.fetcher,
      );
    let r = await send(this.token);
    if (r.status === 401) {
      // Expired or revoked access token: refresh once (throws GoogleAuthRevoked on invalid_grant).
      await dropAccessToken(this.env, this.integrationId);
      this.token = await getAccessToken(this.env, this.integrationId, this.cfg.refreshToken, this.fetcher, true);
      r = await send(this.token);
    }
    return r;
  }
}

export interface SpreadsheetMeta {
  title: string;
  sheets: string[];
  /** Tab name -> Google's numeric sheetId (needed for formatting requests). */
  sheetIds: Record<string, number>;
  /** Tab name -> how many columns its grid has. Writing past the last one is refused by Google. */
  columnCounts: Record<string, number>;
}

/** Title and tab names; null when the app cannot open the file (not picked with the Picker, or deleted). */
export async function spreadsheetMeta(env: Env, integrationId: string, cfg: SheetsConfig, spreadsheetId: string, fetcher: Fetch = fetch): Promise<SpreadsheetMeta | null> {
  const caller = new SheetsCaller(env, integrationId, cfg, fetcher);
  return readMeta(caller, spreadsheetId);
}

async function readMeta(caller: SheetsCaller, spreadsheetId: string): Promise<SpreadsheetMeta | null> {
  const r = await caller.call("GET", `${API}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,gridProperties.columnCount)`);
  if (!r.ok) return null;
  try {
    const data = JSON.parse(r.body) as {
      properties?: { title?: string };
      sheets?: { properties?: { title?: string; sheetId?: number; gridProperties?: { columnCount?: number } } }[];
    };
    const tabs = (data.sheets ?? []).map((x) => x.properties ?? {}).filter((x) => !!x.title);
    return {
      title: data.properties?.title ?? "Spreadsheet",
      sheets: tabs.map((x) => x.title!),
      sheetIds: Object.fromEntries(tabs.map((x) => [x.title!, x.sheetId ?? 0])),
      columnCounts: Object.fromEntries(tabs.map((x) => [x.title!, x.gridProperties?.columnCount ?? 26])),
    };
  } catch {
    return null;
  }
}

/** The tab we write to in a spreadsheet the user picked, so their own tabs are never touched. */
export const SUBMISSIONS_TAB = "Submissions";

/**
 * Open a spreadsheet the user picked and choose where rows go: its "Submissions" tab when it has one (a reconnect),
 * else a new "Submissions" tab we add with the header row frozen. If Google refuses the new tab, the first tab.
 * null when the app cannot open the file.
 */
export async function prepareSpreadsheet(
  env: Env,
  integrationId: string,
  cfg: SheetsConfig,
  spreadsheetId: string,
  fetcher: Fetch = fetch,
): Promise<{ title: string; sheetName: string } | null> {
  const caller = new SheetsCaller(env, integrationId, cfg, fetcher);
  const meta = await readMeta(caller, spreadsheetId);
  if (!meta || meta.sheets.length === 0) return null;
  if (meta.sheets.includes(SUBMISSIONS_TAB)) return { title: meta.title, sheetName: SUBMISSIONS_TAB };
  const r = await caller.call("POST", `${API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    requests: [{ addSheet: { properties: { title: SUBMISSIONS_TAB, gridProperties: { frozenRowCount: 1 } } } }],
  });
  return { title: meta.title, sheetName: r.ok ? SUBMISSIONS_TAB : meta.sheets[0]! };
}

export const spreadsheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit`;

/**
 * Create a spreadsheet in the user's Drive (allowed under drive.file: the app made it). One tab, "Submissions",
 * with the first row frozen so the header stays in view.
 */
export async function createSpreadsheet(
  env: Env,
  integrationId: string,
  cfg: SheetsConfig,
  title: string,
  fetcher: Fetch = fetch,
): Promise<{ spreadsheetId: string; title: string; sheetName: string } | { error: string }> {
  const caller = new SheetsCaller(env, integrationId, cfg, fetcher);
  const sheetName = SUBMISSIONS_TAB;
  const r = await caller.call("POST", `${API}?fields=spreadsheetId,properties.title`, {
    properties: { title },
    sheets: [{ properties: { title: sheetName, gridProperties: { frozenRowCount: 1 } } }],
  });
  if (!r.ok) return { error: googleError(r) };
  try {
    const data = JSON.parse(r.body) as { spreadsheetId?: string; properties?: { title?: string } };
    if (!data.spreadsheetId) return { error: "Google did not return the new spreadsheet." };
    return { spreadsheetId: data.spreadsheetId, title: data.properties?.title ?? title, sheetName };
  } catch {
    return { error: "Google did not return the new spreadsheet." };
  }
}

/** Bold header row, frozen in place. Best effort: a failure here never fails the delivery. */
async function styleHeader(caller: SheetsCaller, spreadsheetId: string, sheetName: string): Promise<void> {
  try {
    const meta = await readMeta(caller, spreadsheetId);
    const sheetId = meta?.sheetIds[sheetName];
    if (sheetId === undefined) return;
    await caller.call("POST", `${API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
      requests: [
        { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: "gridProperties.frozenRowCount" } },
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true } } },
            fields: "userEnteredFormat.textFormat.bold",
          },
        },
      ],
    });
  } catch {
    /* cosmetic only */
  }
}

/**
 * Make sure the tab is at least `needed` columns wide. A tab can be narrower than the new header (a tab trimmed
 * to 4 columns, or one made by Google's table tools), and Google refuses to write past the grid's last column.
 * Returns the failed response, or null when the tab is wide enough.
 */
async function ensureColumns(caller: SheetsCaller, spreadsheetId: string, sheetName: string, needed: number): Promise<OutboundResult | null> {
  const meta = await readMeta(caller, spreadsheetId);
  const sheetId = meta?.sheetIds[sheetName];
  const have = meta?.columnCounts[sheetName];
  if (sheetId === undefined || have === undefined || have >= needed) return null;
  const r = await caller.call("POST", `${API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    requests: [{ appendDimension: { sheetId, dimension: "COLUMNS", length: needed - have } }],
  });
  return r.ok ? null : r;
}

function googleError(r: OutboundResult): string {
  try {
    const msg = (JSON.parse(r.body) as { error?: { message?: string } }).error?.message;
    if (msg) return sanitiseText(`HTTP ${r.status}: ${msg}`);
  } catch {
    /* fall through */
  }
  return r.error ?? "Google Sheets did not answer.";
}

export async function sendSheets(env: Env, integrationId: string, cfg: SheetsConfig, p: DeliveryPayload, fetcher: Fetch = fetch): Promise<SendOutcome> {
  const started = Date.now();
  const fail = (r: OutboundResult | null, error: string, extra: Partial<SendOutcome> = {}): SendOutcome => ({
    ok: false,
    status: r?.status ?? null,
    error,
    durationMs: Date.now() - started,
    retryAfter: r?.retryAfter ?? null,
    ...extra,
  });
  if (!cfg.spreadsheetId || !cfg.sheetName) return fail(null, "Pick a spreadsheet first.", { permanent: true });
  const caller = new SheetsCaller(env, integrationId, cfg, fetcher);
  const base = `${API}/${encodeURIComponent(cfg.spreadsheetId)}/values`;
  const sheet = quoteSheet(cfg.sheetName);
  const gone = (r: OutboundResult) => r.status === 404 || r.status === 403;
  try {
    const head = await caller.call("GET", `${base}/${encodeURIComponent(`${sheet}!1:1`)}?majorDimension=ROWS`);
    if (!head.ok) return fail(head, googleError(head), gone(head) ? { permanent: true, disable: "The spreadsheet was deleted or access to it was removed." } : {});
    const existing = ((JSON.parse(head.body || "{}") as { values?: string[][] }).values?.[0] ?? []).map(String);
    const format = sheetsFormat(cfg);
    const plan = planHeader(existing, wantedColumns(Object.keys(p.fields), format, p.attachments.length > 0));
    if (plan.add.length > 0) {
      const widen = await ensureColumns(caller, cfg.spreadsheetId, cfg.sheetName, plan.header.length);
      if (widen) return fail(widen, googleError(widen));
      const range = `${sheet}!${columnLetter(plan.startColumn)}1`;
      const put = await caller.call("PUT", `${base}/${encodeURIComponent(range)}?valueInputOption=RAW`, { range, majorDimension: "ROWS", values: [plan.add] });
      if (!put.ok) return fail(put, googleError(put));
    }
    const append = await caller.call(
      "POST",
      `${base}/${encodeURIComponent(`${sheet}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      { majorDimension: "ROWS", values: [rowFor(plan.header, p, format)] },
    );
    if (!append.ok) return fail(append, googleError(append), gone(append) ? { permanent: true, disable: "The spreadsheet was deleted or access to it was removed." } : {});
    if (plan.startColumn === 1 && plan.add.length > 0) await styleHeader(caller, cfg.spreadsheetId, cfg.sheetName);
    return { ok: true, status: append.status, error: null, durationMs: Date.now() - started };
  } catch (err) {
    if (err instanceof GoogleAuthRevoked) return fail(null, "Google access was revoked.", { permanent: true, disable: "Google access was revoked. Connect the Google account again." });
    return fail(null, sanitiseText(err instanceof Error ? err.message : "Google Sheets failed."));
  }
}
