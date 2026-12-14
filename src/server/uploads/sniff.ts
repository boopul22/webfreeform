/**
 * File type checks for uploads (T30). A file is accepted only when BOTH its extension is on the allowlist AND its
 * bytes match that extension. Anything that looks like an executable, script, HTML, SVG, XML, a macro document or
 * a disk image is refused whatever it is called. We never decompress anything (T33): archive and office checks
 * only look for plain byte markers, so a zip bomb costs one linear scan of at most the upload limit.
 */

export type SniffKind = "png" | "jpeg" | "gif" | "webp" | "pdf" | "txt" | "csv" | "docx" | "xlsx" | "pptx" | "zip";

export interface SniffOk {
  ok: true;
  kind: SniffKind;
  /** MIME decided from the bytes (stored as uploads.sniffed_type). */
  mime: string;
  /** Archives and office files are stored but not scanned for malware (shown as "Not scanned"). */
  unscanned: boolean;
}
export interface SniffFail {
  ok: false;
  reason: "extension" | "content" | "empty";
}
export type SniffResult = SniffOk | SniffFail;

export const MIME: Record<SniffKind, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
};

/** Extension (lower case, no dot) -> the kind its bytes must match. Everything else is refused. */
const EXTENSIONS: Record<string, SniffKind> = {
  png: "png",
  jpg: "jpeg",
  jpeg: "jpeg",
  gif: "gif",
  webp: "webp",
  pdf: "pdf",
  txt: "txt",
  csv: "csv",
  docx: "docx",
  xlsx: "xlsx",
  pptx: "pptx",
  zip: "zip",
};

/** Image types that may be shown inline when their bytes match (T31). Everything else downloads. */
export const INLINE_MIME = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const UNSCANNED = new Set<SniffKind>(["docx", "xlsx", "pptx", "zip"]);

/** The extension of a display filename, lower case, or "" when there is none. */
export function extensionOf(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase().trim() : "";
}

/** Cheap check before any bytes arrive (GET /upload): is this extension one we could ever accept? */
export function extensionAllowed(filename: string): boolean {
  return Object.hasOwn(EXTENSIONS, extensionOf(filename));
}

const ascii = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0));

function startsWith(b: Uint8Array, sig: number[] | Uint8Array, at = 0): boolean {
  if (b.length < at + sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (b[at + i] !== sig[i]) return false;
  return true;
}

/** Index of `needle` in `hay`, or -1. Uses the native indexOf to jump between candidate first bytes. */
export function indexOfBytes(hay: Uint8Array, needle: Uint8Array, from = 0): number {
  if (needle.length === 0) return 0;
  const first = needle[0]!;
  let i = hay.indexOf(first, from);
  while (i !== -1 && i + needle.length <= hay.length) {
    let j = 1;
    while (j < needle.length && hay[i + j] === needle[j]) j++;
    if (j === needle.length) return i;
    i = hay.indexOf(first, i + 1);
  }
  return -1;
}

/** Executables and other formats refused whatever the extension says. Checked on the first bytes. */
export function looksDangerous(b: Uint8Array): boolean {
  const head = b.subarray(0, 512);
  if (startsWith(head, [0x4d, 0x5a])) return true; // MZ: Windows PE / DOS
  if (startsWith(head, [0x7f, 0x45, 0x4c, 0x46])) return true; // ELF
  for (const m of [
    [0xfe, 0xed, 0xfa, 0xce],
    [0xfe, 0xed, 0xfa, 0xcf],
    [0xce, 0xfa, 0xed, 0xfe],
    [0xcf, 0xfa, 0xed, 0xfe],
    [0xca, 0xfe, 0xba, 0xbe], // Mach-O fat binary (also Java class files)
  ])
    if (startsWith(head, m)) return true;
  if (startsWith(head, [0x23, 0x21])) return true; // "#!" script
  if (startsWith(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return true; // OLE2: .doc/.xls/.msi with macros
  if (startsWith(head, [0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00])) return true; // Windows .lnk
  if (startsWith(head, ascii("\x00asm"))) return true; // WebAssembly
  // ISO 9660 disk image: "CD001" at 0x8001 (only reachable for larger files).
  if (startsWith(b, ascii("CD001"), 0x8001)) return true;
  // Markup that a browser would run: HTML, SVG, XML (also with a BOM or leading whitespace).
  return looksLikeMarkup(head);
}

const MARKUP_RE = /^\s*<(?:!doctype|html|head|body|script|svg|\?xml|iframe|object|embed|meta|xsl|!--)/i;

function looksLikeMarkup(head: Uint8Array): boolean {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: false }).decode(head.subarray(0, 256));
  } catch {
    return false;
  }
  return MARKUP_RE.test(text.replace(/^﻿/, ""));
}

/** Plain text: valid UTF-8, no NUL bytes, no control characters other than tab, CR, LF and form feed. */
function looksLikeText(b: Uint8Array): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return false;
  }
  for (const x of b) if (x < 0x20 && x !== 0x09 && x !== 0x0a && x !== 0x0d && x !== 0x0c) return false;
  return true;
}

const ZIP_LOCAL = [0x50, 0x4b, 0x03, 0x04];
const ZIP_EMPTY = [0x50, 0x4b, 0x05, 0x06];
const CONTENT_TYPES = ascii("[Content_Types].xml");
const VBA = ascii("vbaProject.bin");
const OFFICE_DIR: Record<"docx" | "xlsx" | "pptx", Uint8Array> = { docx: ascii("word/"), xlsx: ascii("xl/"), pptx: ascii("ppt/") };

/** Bytes match the kind? The extension decides the kind; the bytes must agree. */
function matches(kind: SniffKind, b: Uint8Array): boolean {
  switch (kind) {
    case "png":
      return startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpeg":
      return startsWith(b, [0xff, 0xd8, 0xff]);
    case "gif":
      return startsWith(b, ascii("GIF87a")) || startsWith(b, ascii("GIF89a"));
    case "webp":
      return startsWith(b, ascii("RIFF")) && startsWith(b, ascii("WEBP"), 8);
    case "pdf":
      // "%PDF-" within the first 1 KB (some writers put a few bytes before it).
      return indexOfBytes(b.subarray(0, 1024), ascii("%PDF-")) !== -1;
    case "txt":
    case "csv":
      return looksLikeText(b);
    case "zip":
      return startsWith(b, ZIP_LOCAL) || startsWith(b, ZIP_EMPTY);
    case "docx":
    case "xlsx":
    case "pptx":
      // An OOXML package: a zip with [Content_Types].xml and its main folder, and no VBA project (macro docs
      // renamed to .docx/.xlsx/.pptx are refused). Entry names are stored uncompressed, so no inflating needed.
      return (
        startsWith(b, ZIP_LOCAL) &&
        indexOfBytes(b, CONTENT_TYPES) !== -1 &&
        indexOfBytes(b, OFFICE_DIR[kind]) !== -1 &&
        indexOfBytes(b, VBA) === -1
      );
  }
}

/** Decide whether a file may be stored, from its display name and its bytes. */
export function sniff(filename: string, bytes: Uint8Array): SniffResult {
  const kind = EXTENSIONS[extensionOf(filename)];
  if (!kind || !Object.hasOwn(EXTENSIONS, extensionOf(filename))) return { ok: false, reason: "extension" };
  if (bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (looksDangerous(bytes)) return { ok: false, reason: "content" };
  if (!matches(kind, bytes)) return { ok: false, reason: "content" };
  return { ok: true, kind, mime: MIME[kind], unscanned: UNSCANNED.has(kind) };
}

/** Archives and office files are stored without a malware scan; the UI says so. */
export const isUnscannedMime = (mime: string | null | undefined) =>
  mime === MIME.zip || mime === MIME.docx || mime === MIME.xlsx || mime === MIME.pptx;

/** Short reason for visitors. */
export function sniffMessage(r: SniffFail, filename: string): string {
  if (r.reason === "empty") return `The file "${filename}" is empty.`;
  if (r.reason === "extension") return `Files like "${filename}" can't be uploaded. Use PNG, JPG, GIF, WebP, PDF, TXT, CSV, DOCX, XLSX, PPTX or ZIP.`;
  return `The file "${filename}" doesn't match its type, or is a type we don't accept.`;
}
