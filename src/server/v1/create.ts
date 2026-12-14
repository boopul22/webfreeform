import { z } from "zod";
import type { ApiKeyAuth } from "../apikeys";
import type { Env, PendingSubmission } from "../env";
import { loadForm } from "../forms";
import { notificationSubject } from "../email/templates/notification";
import { newId } from "../ids";
import { LIMITS, looksLikeEmail, oneLine, RESERVED } from "../parse";
import { isOverQuota, OVER_QUOTA_MESSAGE, secondsUntilNextMonth } from "../quota";
import { clientIp, hashIp } from "../ratelimit";
import { checkSpam } from "../spam";
import { hasConfiguredLinkOrigin } from "../unsubscribe";
import { resolveSubmissionUploads, type IncomingFile } from "../uploads";
import { v1Form } from "./data";
import { v1Error } from "./http";

/**
 * POST /v1/submissions (needs submissions:write). Enters the same pipeline as /submit after its browser-only
 * gates: no captcha, no allowed-domains check, no honeypot. Form status, the monthly quota, the content filter
 * (the form's spam level) and, in the consumer, the per-IP daily cap and the spam ceiling all still apply.
 * The submission is queued as an `ingest` job with source 'api', exactly like a form post.
 */

/** 10 MB of files (the per-submission limit) is about 13.4 MB of base64. */
const MAX_ATTACHMENT_B64 = 14_000_000;

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const createSubmissionSchema = z.object({
  form_id: z.string().max(40),
  fields: z.record(z.string(), z.union([scalar, z.array(scalar).max(100)])),
  subject: z.string().max(1000).optional(),
  from_name: z.string().max(1000).optional(),
  replyto: z.string().max(1000).optional(),
  cc: z.union([z.string().max(1000), z.array(z.string().max(254)).max(20)]).optional(),
  bcc: z.unknown().optional(),
  preheader: z.unknown().optional(),
  metadata: z
    .object({
      ip: z.string().max(64).optional(),
      user_agent: z.string().max(2000).optional(),
      site_url: z.string().max(2048).optional(),
    })
    .optional(),
  attachments: z
    .array(
      z.object({
        filename: z.string().min(1).max(255),
        /** Base64 (standard or URL-safe; a data: URL prefix is accepted). */
        content: z.string().max(MAX_ATTACHMENT_B64),
        content_type: z.string().max(200).optional(),
        field_name: z.string().max(200).optional(),
      }),
    )
    .max(10)
    .optional(),
});

export type CreateSubmissionBody = z.infer<typeof createSubmissionSchema>;

const IPV4 = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6 = /^[0-9a-f:]{2,39}$/i;
export const looksLikeIp = (s: string) => IPV4.test(s) || (s.includes(":") && IPV6.test(s));

function siteUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 2048) : null;
  } catch {
    return null;
  }
}

/** Same field rules as /submit (parse.ts LIMITS): names trimmed, reserved names dropped, arrays joined with ", ". */
export function normaliseFields(input: CreateSubmissionBody["fields"]): Record<string, string> {
  const fields: Record<string, string> = Object.create(null);
  const utf8 = new TextEncoder();
  let bytes = 0;
  let count = 0;
  for (const [rawName, value] of Object.entries(input)) {
    const name = rawName.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, LIMITS.maxNameLength);
    if (!name || RESERVED.has(name.toLowerCase()) || value === null) continue;
    const text = (Array.isArray(value) ? value.filter((v) => v !== null).map(String).join(", ") : String(value)).slice(0, LIMITS.maxValueLength);
    if (++count > LIMITS.maxFields) throw v1Error(400, "bad_request", `Too many fields (max ${LIMITS.maxFields}).`);
    bytes += utf8.encode(name).byteLength + utf8.encode(text).byteLength;
    if (bytes > LIMITS.maxFieldsBytes) throw v1Error(413, "bad_request", "The submission is too large.");
    fields[name] = text;
  }
  if (count === 0) throw v1Error(400, "bad_request", "fields must hold at least one field.");
  return fields;
}

/** Decode base64 attachments. Size, count, type sniffing and the form's opt-in are checked by the uploads module. */
export function decodeAttachments(list: NonNullable<CreateSubmissionBody["attachments"]>): IncomingFile[] {
  return list.map((a, i) => {
    const b64 = a.content.replace(/^data:[^,]{0,200},/, "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    let bin: string;
    try {
      bin = atob(b64);
    } catch {
      throw v1Error(400, "bad_request", `attachments.${i}.content is not valid base64.`);
    }
    const bytes = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    return { fieldName: a.field_name ?? "attachment", filename: a.filename, type: a.content_type ?? "", bytes };
  });
}

export async function createV1Submission(
  env: Env,
  k: ApiKeyAuth,
  body: CreateSubmissionBody,
  req: Request,
  now = Date.now(),
): Promise<{ id: string; form_id: string; submitted_at: string }> {
  const row = await v1Form(env, k, body.form_id);
  const form = await loadForm(env, row.access_key);
  if (!form) throw v1Error(404, "not_found", "Form not found.");
  if (form.status !== "active") throw v1Error(403, "submission_rejected", "This form is not accepting submissions right now.");
  if (await isOverQuota(env, form.ownerId, now)) {
    throw v1Error(429, "submission_rejected", OVER_QUOTA_MESSAGE, secondsUntilNextMonth(now));
  }

  const fields = normaliseFields(body.fields);

  // Files: same limits, type checks and opt-in as /submit (WP2). Unlike a form post, a form that does not accept
  // files is an error here, so an integration never loses attachments without being told.
  const incoming = body.attachments?.length ? decodeAttachments(body.attachments) : [];
  const uploads = await resolveSubmissionUploads(env, form, incoming, null, now);
  if (!uploads.ok) throw v1Error(uploads.status, "bad_request", uploads.message);
  if (incoming.length > 0 && uploads.uploadIds.length === 0) {
    throw v1Error(400, "bad_request", "This form does not accept files. Turn on file uploads in the form's settings, or send the fields only.");
  }

  const spamReason = form.spamFilter ? checkSpam(fields, form.spamLevel) : null;

  // The per-IP daily cap counts the visitor's IP when the caller passes it, else the caller's own IP.
  const visitorIp = body.metadata?.ip?.trim();
  const ip = visitorIp && looksLikeIp(visitorIp) ? visitorIp : clientIp(req);
  const submitterEmail = fields.email ?? fields.Email ?? null;
  const replyCandidate = (body.replyto ?? "").trim();
  const ccRaw = Array.isArray(body.cc) ? body.cc.join(",") : body.cc;

  const submission: PendingSubmission = {
    id: newId("sub", now),
    formId: form.formId,
    ownerId: form.ownerId,
    createdAt: now,
    isSpam: spamReason !== null,
    spamReason,
    email: submitterEmail && looksLikeEmail(submitterEmail) ? submitterEmail : null,
    senderName: fields.name ? oneLine(fields.name, 120) : null,
    subject: (body.subject ? oneLine(body.subject) : "") || (form.defaultSubject ? notificationSubject(form.defaultSubject, fields) : null),
    fromName: body.from_name ? oneLine(body.from_name, 80) || null : null,
    replyTo: replyCandidate && looksLikeEmail(replyCandidate) ? replyCandidate : null,
    siteUrl: siteUrl(body.metadata?.site_url),
    ipHash: ip ? await hashIp(env, ip) : null,
    userAgent: body.metadata?.user_agent ? oneLine(body.metadata.user_agent, 300) : null,
    country: null,
    fields,
    // Raw IP only with the owner's opt-in (D9), and only the visitor's, never our caller's server.
    ipAddress: form.showVisitorIp && visitorIp && looksLikeIp(visitorIp) ? visitorIp : null,
    // `cc` is the API name of `ccemail`: honoured only when the form allows it, and the consumer keeps only the
    // owner's verified addresses. `bcc` and `preheader` are accepted and ignored.
    ccRequested: form.allowCcField && ccRaw ? ccRaw.slice(0, 1000) : null,
    webhookRequested: null,
    uploadIds: uploads.uploadIds,
    source: "api",
    linkOrigin: hasConfiguredLinkOrigin(env) ? null : new URL(req.url).origin,
  };
  await uploads.store();
  await env.JOBS.send({ t: "ingest", submission });
  return { id: submission.id, form_id: submission.formId, submitted_at: new Date(now).toISOString() };
}
