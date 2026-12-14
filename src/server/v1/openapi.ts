/**
 * OpenAPI 3.1 description of the Submissions REST API v1 (W1-A). Served at GET /v1/openapi.json without a key.
 * Hand-written to match src/server/v1/routes.ts, data.ts and create.ts; tests/unit/mcp.test.ts checks that every
 * v1 route appears here. Keep it in step with src/content/docs/reference/submissions-api.md.
 */

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const resp = (name: string) => ({ $ref: `#/components/responses/${name}` });
const json = (schema: unknown) => ({ "application/json": { schema } });

const rateHeaders = {
  "X-RateLimit-Limit": { $ref: "#/components/headers/X-RateLimit-Limit" },
  "X-RateLimit-Remaining": { $ref: "#/components/headers/X-RateLimit-Remaining" },
  "X-RateLimit-Reset": { $ref: "#/components/headers/X-RateLimit-Reset" },
};

const commonErrors = {
  "401": resp("Unauthorized"),
  "403": resp("Forbidden"),
  "429": resp("RateLimited"),
  "500": resp("ServerError"),
};

const scalar = { type: ["string", "number", "boolean", "null"] };

export function openApiSpec(serverUrl = "https://api.webfreeform.com") {
  return {
    openapi: "3.1.0",
    info: {
      title: "WebfreeForm Submissions API",
      version: "1.0.0",
      summary: "Read your forms and submissions, and create submissions from your server.",
      description:
        "Server-to-server API for WebfreeForm. Authenticate with a secret API key from Account > API keys, sent as `Authorization: Bearer wff_live_...`. " +
        "A key in a URL query string is revoked at once. Field names follow the Web3Forms v1 API. Guide: https://webfreeform.com/docs/reference/submissions-api",
      license: { name: "AGPL-3.0-only", identifier: "AGPL-3.0-only" },
    },
    servers: [{ url: `${serverUrl}/v1` }],
    security: [{ apiKey: [] }],
    tags: [{ name: "Forms" }, { name: "Submissions" }],
    paths: {
      "/forms": {
        get: {
          operationId: "listForms",
          tags: ["Forms"],
          summary: "List forms",
          description: "Forms the key can use, newest first. Needs the `forms:read` permission. A key limited to some forms only sees those.",
          "x-required-scope": "forms:read",
          responses: {
            "200": { description: "The forms.", headers: rateHeaders, content: json({ type: "object", required: ["data"], properties: { data: { type: "array", items: ref("Form") } } }) },
            ...commonErrors,
          },
        },
      },
      "/submissions": {
        get: {
          operationId: "listSubmissions",
          tags: ["Submissions"],
          summary: "List submissions",
          description: "Inbox submissions, newest first. Spam and submissions past their retention date are left out. Needs `submissions:read`.",
          "x-required-scope": "submissions:read",
          parameters: [
            { name: "form_id", in: "query", required: false, description: "Only this form. Defaults to every form the key can use; an unknown or foreign form is 404.", schema: ref("FormId") },
            { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } },
            { name: "cursor", in: "query", required: false, description: "`next_cursor` from the previous page.", schema: ref("SubmissionId") },
          ],
          responses: {
            "200": { description: "One page of submissions.", headers: rateHeaders, content: json(ref("SubmissionPage")) },
            "400": resp("BadRequest"),
            "404": resp("NotFound"),
            ...commonErrors,
          },
        },
        post: {
          operationId: "createSubmission",
          tags: ["Submissions"],
          summary: "Create a submission",
          description:
            "Queues a submission through the same pipeline as a form post: field rules, the form's spam filter, the monthly limit, the per-IP daily cap, notifications and integrations. " +
            "Captcha and allowed domains are skipped. Spam is accepted with 201 and stored in the spam folder. Needs `submissions:write`.",
          "x-required-scope": "submissions:write",
          requestBody: { required: true, content: json(ref("CreateSubmission")) },
          responses: {
            "201": {
              description: "Queued.",
              headers: rateHeaders,
              content: json({ type: "object", required: ["data"], properties: { data: ref("CreatedSubmission") } }),
            },
            "400": resp("BadRequest"),
            "404": resp("NotFound"),
            "413": resp("BadRequest"),
            "415": resp("BadRequest"),
            ...commonErrors,
          },
        },
      },
      "/submissions/{id}": {
        get: {
          operationId: "getSubmission",
          tags: ["Submissions"],
          summary: "Get one submission",
          description: "One submission by id, from the inbox or the spam folder. Needs `submissions:read`.",
          "x-required-scope": "submissions:read",
          parameters: [{ name: "id", in: "path", required: true, schema: ref("SubmissionId") }],
          responses: {
            "200": { description: "The submission.", headers: rateHeaders, content: json({ type: "object", required: ["data"], properties: { data: ref("Submission") } }) },
            "404": resp("NotFound"),
            ...commonErrors,
          },
        },
      },
    },
    components: {
      securitySchemes: {
        apiKey: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "wff_live_<49 letters and digits>",
          description: "Secret API key. Permissions: `forms:read`, `submissions:read` (every key), `submissions:write`, and `forms:write` (form set-up, used by the MCP server). Never put it in a URL.",
        },
      },
      headers: {
        "X-RateLimit-Limit": { description: "Requests allowed per key per hour.", schema: { type: "integer" } },
        "X-RateLimit-Remaining": { description: "Requests left this hour.", schema: { type: "integer" } },
        "X-RateLimit-Reset": { description: "Seconds until the hourly count resets.", schema: { type: "integer" } },
        "Retry-After": { description: "Seconds to wait before retrying.", schema: { type: "integer" } },
      },
      schemas: {
        FormId: { type: "string", pattern: "^frm_[0-9A-Z]{26}$", examples: ["frm_01JF8Q2Z6Y3V4W5X6Y7Z8A9B0C"] },
        SubmissionId: { type: "string", pattern: "^sub_[0-9A-Z]{26}$", examples: ["sub_01JFA1B2C3D4E5F6G7H8J9K0M1"] },
        Form: {
          type: "object",
          required: ["form_id", "form_name", "created_at", "total_count"],
          properties: {
            form_id: ref("FormId"),
            form_name: { type: "string" },
            created_at: { type: "string", format: "date-time" },
            total_count: { type: "integer", description: "Submissions in the inbox; spam is not counted." },
          },
        },
        Attachment: {
          type: "object",
          required: ["id", "filename", "size", "content_type", "url"],
          properties: {
            id: { type: "string" },
            filename: { type: "string" },
            size: { type: "integer", description: "Bytes." },
            content_type: { type: "string", description: "Detected from the file itself." },
            url: { type: "string", format: "uri", description: "Signed download link, valid for one hour." },
          },
        },
        Submission: {
          type: "object",
          required: ["id", "form_id", "submitted_at", "ip_address", "user_agent", "site_url", "fields", "attachments"],
          properties: {
            id: ref("SubmissionId"),
            form_id: ref("FormId"),
            submitted_at: { type: "string", format: "date-time" },
            ip_address: { type: ["string", "null"], description: "Null unless the form had Show visitor IP on when the submission arrived." },
            user_agent: { type: ["string", "null"] },
            site_url: { type: ["string", "null"] },
            fields: { type: "object", additionalProperties: { type: "string" }, description: "Field values are always strings." },
            attachments: { type: "array", items: ref("Attachment") },
          },
        },
        SubmissionPage: {
          type: "object",
          required: ["data", "has_more", "next_cursor"],
          properties: {
            data: { type: "array", items: ref("Submission") },
            has_more: { type: "boolean" },
            next_cursor: { oneOf: [ref("SubmissionId"), { type: "null" }] },
          },
        },
        CreateSubmission: {
          type: "object",
          required: ["form_id", "fields"],
          properties: {
            form_id: ref("FormId"),
            fields: {
              type: "object",
              description: "1 to 100 fields. Arrays are joined with \", \"; null is skipped; reserved names such as access_key are dropped.",
              additionalProperties: { anyOf: [scalar, { type: "array", items: scalar, maxItems: 100 }] },
            },
            subject: { type: "string", maxLength: 1000 },
            from_name: { type: "string", maxLength: 1000 },
            replyto: { type: "string", maxLength: 1000 },
            cc: { anyOf: [{ type: "string", maxLength: 1000 }, { type: "array", items: { type: "string", maxLength: 254 }, maxItems: 20 }] },
            bcc: { description: "Accepted and ignored." },
            preheader: { description: "Accepted and ignored." },
            metadata: {
              type: "object",
              properties: {
                ip: { type: "string", maxLength: 64, description: "The visitor's IP, for the per-IP daily cap." },
                user_agent: { type: "string", maxLength: 2000 },
                site_url: { type: "string", maxLength: 2048 },
              },
            },
            attachments: {
              type: "array",
              maxItems: 10,
              items: {
                type: "object",
                required: ["filename", "content"],
                properties: {
                  filename: { type: "string", minLength: 1, maxLength: 255 },
                  content: { type: "string", contentEncoding: "base64" },
                  content_type: { type: "string", maxLength: 200 },
                  field_name: { type: "string", maxLength: 200 },
                },
              },
            },
          },
        },
        CreatedSubmission: {
          type: "object",
          required: ["id", "form_id", "submitted_at"],
          properties: { id: ref("SubmissionId"), form_id: ref("FormId"), submitted_at: { type: "string", format: "date-time" } },
        },
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string", enum: ["bad_request", "submission_rejected", "unauthorized", "forbidden", "not_found", "rate_limit_exceeded", "server_error"] },
                message: { type: "string" },
              },
            },
          },
        },
      },
      responses: {
        BadRequest: { description: "Invalid input (`bad_request`).", content: json(ref("Error")) },
        Unauthorized: {
          description: "No key, an unknown, revoked or expired key, or a key sent in the URL (`unauthorized`).",
          headers: { "WWW-Authenticate": { schema: { type: "string" } } },
          content: json(ref("Error")),
        },
        Forbidden: { description: "Missing permission (`forbidden`), or the form is paused (`submission_rejected`).", content: json(ref("Error")) },
        NotFound: { description: "Unknown path, or a form or submission the key can't see (`not_found`).", content: json(ref("Error")) },
        RateLimited: {
          description: "Hourly or burst limit reached (`rate_limit_exceeded`), or the monthly submission limit (`submission_rejected`).",
          headers: { "Retry-After": { $ref: "#/components/headers/Retry-After" } },
          content: json(ref("Error")),
        },
        ServerError: { description: "Something went wrong on our side (`server_error`).", content: json(ref("Error")) },
      },
    },
  } as const;
}
