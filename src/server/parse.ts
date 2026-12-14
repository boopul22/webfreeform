/** Reserved field names: control fields that are never shown as form content. */
export const RESERVED = new Set([
  "access_key",
  "apikey",
  "subject",
  "from_name",
  "replyto",
  "redirect",
  "botcheck",
  "ccemail",
  "webhook",
  "h-captcha-response",
  "g-recaptcha-response",
  "recaptcha_response",
  "cf-turnstile-response",
  // W1-C source capture (src/server/source.ts): stored in submissions.source_meta, never as form content.
  "_utm_source",
  "_utm_medium",
  "_utm_campaign",
  "_utm_term",
  "_utm_content",
  "_referrer",
]);

export const LIMITS = {
  maxFields: 100,
  maxValueLength: 10_000,
  maxNameLength: 200,
  /** JSON and urlencoded bodies. */
  maxBodyBytes: 1_000_000,
  // Multipart bodies may carry files: up to 10 MB of files per submission (features.ts uploads limit) plus the
  // text fields and the multipart framing. The read is counted and capped; Content-Length is never trusted.
  maxMultipartBytes: 11 * 1024 * 1024,
  /** File parts kept from one multipart body. The uploads module applies the plan's (lower) per-submission limit. */
  maxFileParts: 20,
  /**
   * All field names plus values, in UTF-8 bytes. Keeps one submission well under the 128 KB queue message limit
   * and bounds what one request can store.
   */
  maxFieldsBytes: 64_000,
};

export class ParseError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A file part of a multipart body, held in memory (the body cap bounds the total). */
export interface ParsedFile {
  /** The form input name, e.g. "resume" ([] suffix removed). */
  fieldName: string;
  /** The name the browser sent. Untrusted: the uploads module sanitises it for display and never uses it as a key. */
  filename: string;
  /** The type the browser claimed. Untrusted: the uploads module decides the type from the bytes. */
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export interface ParsedBody {
  raw: Record<string, string>;
  wantsJson: boolean;
  /** Non-empty file parts (multipart only). Whether they are stored is up to submit.ts and the form's settings. */
  files: ParsedFile[];
  /** File parts not kept: empty inputs (no file chosen). */
  filesIgnored: number;
}

const TOO_LARGE = "Request body is too large.";

/**
 * Read the body, counting the bytes actually received. Content-Length is only a hint: a chunked request has
 * none, and the declared value can lie. The read stops as soon as the cap is passed.
 */
/** Body as UTF-8 text, or null when it passes the cap (read with readCapped, so a huge body is never buffered). */
export async function readCappedText(req: Request, max: number): Promise<string | null> {
  try {
    return new TextDecoder().decode(await readCapped(req, max));
  } catch (e) {
    if (e instanceof ParseError) return null;
    throw e;
  }
}

export async function readCapped(req: Request, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > max) throw new ParseError(413, TOO_LARGE);
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      throw new ParseError(413, TOO_LARGE);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** Parse JSON, urlencoded or multipart bodies into one flat string map. */
export async function parseSubmission(req: Request): Promise<ParsedBody> {
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  const accept = (req.headers.get("accept") ?? "").toLowerCase();
  const isJson = type.includes("application/json");
  const isMultipart = type.includes("multipart/form-data");
  if (!isJson && !isMultipart && !type.includes("application/x-www-form-urlencoded")) {
    throw new ParseError(400, "Unsupported content type. Send JSON, urlencoded or multipart form data.");
  }
  const body = await readCapped(req, isMultipart ? LIMITS.maxMultipartBytes : LIMITS.maxBodyBytes);

  // No prototype: a field called "toString" or "__proto__" is just a field, never an inherited property.
  const raw: Record<string, string> = Object.create(null);
  let count = 0;
  let bytes = 0;
  let filesIgnored = 0;
  const files: ParsedFile[] = [];
  const utf8 = new TextEncoder();
  const add = (name: string, value: string) => {
    const key = name.replace(/\[\]$/, "").trim().slice(0, LIMITS.maxNameLength);
    if (!key) return; // nameless fields are dropped
    const exists = Object.hasOwn(raw, key);
    if (!exists && count >= LIMITS.maxFields) {
      throw new ParseError(400, `Too many fields (max ${LIMITS.maxFields}).`);
    }
    const v = value.slice(0, LIMITS.maxValueLength);
    bytes += utf8.encode(v).byteLength + (exists ? 2 : utf8.encode(key).byteLength);
    if (bytes > LIMITS.maxFieldsBytes) throw new ParseError(413, "The submission is too large.");
    if (!exists) count++;
    // Same-name fields (checkboxes) are joined. The joined value has the same cap as a single value, so one
    // name repeated many times cannot build an unbounded string.
    raw[key] = (exists ? `${raw[key]}, ${v}` : v).slice(0, LIMITS.maxValueLength);
  };

  if (isJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder().decode(body));
    } catch {
      throw new ParseError(400, "Invalid JSON body.");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ParseError(400, "JSON body must be an object.");
    }
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === null || v === undefined) continue;
      if (Array.isArray(v)) v.forEach((item) => add(k, String(item)));
      else add(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    }
  } else {
    let form: FormData;
    try {
      form = await new Response(body, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
    } catch {
      throw new ParseError(400, "Invalid form body.");
    }
    for (const [k, v] of form.entries()) {
      if (typeof v === "string") {
        add(k, v);
        continue;
      }
      // A file input with nothing chosen still sends an empty part with filename "".
      if (v.size === 0) {
        filesIgnored++;
        continue;
      }
      if (files.length >= LIMITS.maxFileParts) throw new ParseError(400, `Too many files (max ${LIMITS.maxFileParts}).`);
      files.push({
        fieldName: k.replace(/\[\]$/, "").trim().slice(0, LIMITS.maxNameLength),
        filename: String(v.name ?? "").slice(0, 1000),
        type: String(v.type ?? "").slice(0, 200),
        bytes: new Uint8Array(await v.arrayBuffer()),
      });
    }
  }

  const wantsJson = isJson || accept.includes("application/json");
  return { raw, wantsJson, files, filesIgnored };
}

/** Strip CR/LF so values can never inject email headers. */
export const oneLine = (s: string, max = 200) => s.replace(/[\r\n]+/g, " ").trim().slice(0, max);

/**
 * One plain address. The length check runs first and the domain is matched label by label (no "." inside a
 * label), so the regex is linear: a crafted 10,000-character value cannot make it backtrack.
 */
export const looksLikeEmail = (s: string) =>
  s.length <= 254 && /^[^\s@<>,;"]+@[^\s@<>,;".]+(?:\.[^\s@<>,;".]+)+$/.test(s);
