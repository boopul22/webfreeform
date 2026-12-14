import { z } from "zod";
import { hasScope, type ApiKeyAuth } from "../apikeys";
import type { ApiScope } from "../app/features";
import type { Env } from "../env";
import { createSubmissionSchema, createV1Submission } from "../v1/create";
import { MAX_LIMIT, v1GetSubmission, v1ListForms, v1ListSubmissions } from "../v1/data";
import { FORM_TOOLS } from "./formTools";

/**
 * MCP tools (W1-A). Thin wrappers over the /v1 data functions, so tenancy, form restrictions, spam checks and the
 * monthly quota behave exactly as they do on the REST API. Each tool needs one API key scope; tools/list only shows
 * the tools the key can use, and tools/call refuses the rest.
 */

export interface ToolContext {
  env: Env;
  key: ApiKeyAuth;
  /** The original request, used by create_submission for the caller's IP and link origin. */
  req: Request;
  /** Origin that attachment download links are built on. */
  origin: string;
}

interface Tool {
  name: string;
  title: string;
  description: string;
  scope: ApiScope;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, boolean | string>;
  args: z.ZodType;
  run(ctx: ToolContext, args: never): Promise<Record<string, unknown>>;
}

/** Default page size for list tools. Smaller than the REST default so answers fit an assistant's context. */
export const MCP_DEFAULT_LIMIT = 20;

const FORM_ID = { type: "string", description: "Form id, starting with frm_. Get it from list_forms.", pattern: "^frm_[0-9A-Z]{26}$" };
const LIMIT = { type: "integer", minimum: 1, maximum: MAX_LIMIT, default: MCP_DEFAULT_LIMIT, description: `How many submissions to return (1 to ${MAX_LIMIT}).` };
const CURSOR = { type: "string", description: "next_cursor from the previous page, to get older submissions." };
const INCLUDE_SPAM = { type: "boolean", default: false, description: "Also return submissions marked as spam. Each item then has is_spam." };

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const isoDate = z
  .string()
  .max(40)
  .refine((s) => Number.isFinite(Date.parse(s)), "must be an ISO 8601 date or date-time, like 2026-12-01 or 2026-12-01T09:00:00Z");
const toMs = (s: string | undefined) => (s === undefined ? undefined : Date.parse(s));

const listArgs = z.object({
  form_id: z.string().max(40),
  limit: z.number().int().min(1).max(MAX_LIMIT).optional(),
  cursor: z.string().max(40).optional(),
  include_spam: z.boolean().optional(),
  since: isoDate.optional(),
  until: isoDate.optional(),
});

const searchArgs = z.object({
  form_id: z.string().max(40),
  query: z.string().trim().min(1).max(40),
  limit: z.number().int().min(1).max(MAX_LIMIT).optional(),
  cursor: z.string().max(40).optional(),
  include_spam: z.boolean().optional(),
});

const createArgs = z.object({
  form_id: z.string().max(40),
  fields: createSubmissionSchema.shape.fields,
  subject: z.string().max(1000).optional(),
  from_name: z.string().max(1000).optional(),
  replyto: z.string().max(1000).optional(),
});

export const TOOLS: Tool[] = [
  {
    name: "list_forms",
    title: "List forms",
    description:
      "List the forms this API key can see, newest first, with each form's id, name, creation time and total submission count. Call this first to find form ids.",
    scope: "forms:read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "List forms", ...readOnly },
    args: z.object({}).passthrough(),
    run: async (ctx: ToolContext) => ({ data: await v1ListForms(ctx.env, ctx.key) }),
  },
  {
    name: "list_submissions",
    title: "List submissions",
    description:
      "List a form's submissions, newest first. Spam is left out unless include_spam is true. Use since and until (ISO 8601, UTC) to limit the time range. When has_more is true, pass next_cursor as cursor to get the next page.",
    scope: "submissions:read",
    inputSchema: {
      type: "object",
      properties: {
        form_id: FORM_ID,
        limit: LIMIT,
        cursor: CURSOR,
        include_spam: INCLUDE_SPAM,
        since: { type: "string", description: "Only submissions on or after this time (ISO 8601, for example 2026-12-01 or 2026-12-01T09:00:00Z)." },
        until: { type: "string", description: "Only submissions on or before this time (ISO 8601)." },
      },
      required: ["form_id"],
      additionalProperties: false,
    },
    annotations: { title: "List submissions", ...readOnly },
    args: listArgs,
    run: async (ctx: ToolContext, a: z.infer<typeof listArgs>) =>
      v1ListSubmissions(
        ctx.env,
        ctx.key,
        {
          formId: a.form_id,
          limit: String(a.limit ?? MCP_DEFAULT_LIMIT),
          cursor: a.cursor,
          includeSpam: a.include_spam,
          since: toMs(a.since),
          until: toMs(a.until),
        },
        ctx.origin,
      ),
  },
  {
    name: "get_submission",
    title: "Get a submission",
    description: "Get one submission by id (starting with sub_), with all its fields and download links for any attached files.",
    scope: "submissions:read",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Submission id, starting with sub_.", pattern: "^sub_[0-9A-Z]{26}$" } },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { title: "Get a submission", ...readOnly },
    args: z.object({ id: z.string().max(40) }),
    run: async (ctx: ToolContext, a: { id: string }) => ({ data: await v1GetSubmission(ctx.env, ctx.key, a.id, ctx.origin) }),
  },
  {
    name: "search_submissions",
    title: "Search submissions",
    description:
      "Find a form's submissions whose fields, email or subject contain the query text (not case sensitive for English letters, up to 40 characters). Each call scans the 2,000 most recent submissions before the cursor; when has_more is true, pass next_cursor as cursor to keep searching older ones.",
    scope: "submissions:read",
    inputSchema: {
      type: "object",
      properties: {
        form_id: FORM_ID,
        query: { type: "string", minLength: 1, maxLength: 40, description: "Text to look for, such as a name, email address or word." },
        limit: LIMIT,
        cursor: CURSOR,
        include_spam: INCLUDE_SPAM,
      },
      required: ["form_id", "query"],
      additionalProperties: false,
    },
    annotations: { title: "Search submissions", ...readOnly },
    args: searchArgs,
    run: async (ctx: ToolContext, a: z.infer<typeof searchArgs>) =>
      v1ListSubmissions(
        ctx.env,
        ctx.key,
        { formId: a.form_id, q: a.query, limit: String(a.limit ?? MCP_DEFAULT_LIMIT), cursor: a.cursor, includeSpam: a.include_spam },
        ctx.origin,
      ),
  },
  {
    name: "create_submission",
    title: "Create a submission",
    description:
      "Add a submission to a form, as if someone had filled it in. It goes through the same checks as the REST API: the form must be active, the monthly quota applies, the form's spam filter runs, and the usual notifications and integrations follow. Needs an API key with the submissions:write permission.",
    scope: "submissions:write",
    inputSchema: {
      type: "object",
      properties: {
        form_id: FORM_ID,
        fields: {
          type: "object",
          description: 'The form fields, such as {"name": "Ann", "email": "ann@example.com", "message": "Hello"}. Values are text, numbers, true/false or lists of those.',
          additionalProperties: {
            anyOf: [
              { type: ["string", "number", "boolean", "null"] },
              { type: "array", items: { type: ["string", "number", "boolean", "null"] }, maxItems: 100 },
            ],
          },
        },
        subject: { type: "string", maxLength: 1000, description: "Subject for the notification email. Defaults to the form's subject." },
        from_name: { type: "string", maxLength: 1000, description: "Sender name shown on the notification email." },
        replyto: { type: "string", maxLength: 1000, description: "Reply-to address for the notification email." },
      },
      required: ["form_id", "fields"],
      additionalProperties: false,
    },
    annotations: { title: "Create a submission", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    args: createArgs,
    run: async (ctx: ToolContext, a: z.infer<typeof createArgs>) => {
      const body = createSubmissionSchema.parse(a);
      return { data: await createV1Submission(ctx.env, ctx.key, body, ctx.req) };
    },
  },
];

// Form set-up tools (formTools.ts) go right after list_forms, so assistants see the set-up flow in order.
TOOLS.splice(1, 0, ...(FORM_TOOLS as unknown as Tool[]));

export const findTool = (name: string) => TOOLS.find((t) => t.name === name);

export const toolsForKey = (key: ApiKeyAuth) =>
  TOOLS.filter((t) => hasScope(key, t.scope)).map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: t.annotations,
  }));
