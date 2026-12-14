import { Hono } from "hono";
import { hasScope } from "../apikeys";
import type { ApiScope } from "../app/features";
import { requireApiKey } from "./auth";
import { openApiSpec } from "./openapi";
import { createSubmissionSchema, createV1Submission } from "./create";
import { v1GetSubmission, v1ListForms, v1ListSubmissions } from "./data";
import { apiOrigin, errorResponse, V1Failure, v1Error, type V1Context, type V1Env } from "./http";

/**
 * Public Submissions REST API v1. OWNER: WP4. Mounted at /v1 in src/worker.ts (CORS: *, no credentials).
 *   GET /v1/forms, GET /v1/submissions, GET /v1/submissions/:id, POST /v1/submissions, GET /v1/openapi.json (no key)
 * Bearer keys only (a key in the query string is revoked and refused), scopes, per-key rate limits,
 * errors as { error: { code, message } } (types V1Error in src/server/app/types.ts).
 * Docs: src/content/docs/reference/submissions-api.md.
 */

/** JSON bodies for POST /v1/submissions: up to 10 MB of files as base64 plus the fields. */
const MAX_BODY_BYTES = 14_500_000;

const need = (c: V1Context, scope: ApiScope) => {
  if (!hasScope(c.get("apiKey"), scope)) throw v1Error(403, "forbidden", `This API key does not have the ${scope} permission.`);
};

async function readJson(req: Request): Promise<unknown> {
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  if (!type.includes("application/json")) throw v1Error(415, "bad_request", "Send a JSON body with Content-Type: application/json.");
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw v1Error(413, "bad_request", "Request body is too large.");
  const buf = await req.arrayBuffer();
  if (buf.byteLength > MAX_BODY_BYTES) throw v1Error(413, "bad_request", "Request body is too large.");
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    throw v1Error(400, "bad_request", "Invalid JSON body.");
  }
}

export const v1Routes = new Hono<V1Env>();

// The OpenAPI description is public (no key) and cacheable. Registered before the key middleware so it never runs.
v1Routes.get("/openapi.json", (c) => {
  c.header("Cache-Control", "public, max-age=3600");
  c.header("X-Content-Type-Options", "nosniff");
  return c.json(openApiSpec(c.env.API_HOST ? `https://${c.env.API_HOST}` : new URL(c.req.url).origin));
});

v1Routes.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});
v1Routes.use("*", requireApiKey);

v1Routes.get("/forms", async (c) => {
  need(c, "forms:read");
  return c.json({ data: await v1ListForms(c.env, c.get("apiKey")) });
});

v1Routes.get("/submissions", async (c) => {
  need(c, "submissions:read");
  const q = c.req.query();
  const page = await v1ListSubmissions(c.env, c.get("apiKey"), { formId: q.form_id, limit: q.limit, cursor: q.cursor }, apiOrigin(c));
  return c.json(page);
});

v1Routes.get("/submissions/:id", async (c) => {
  need(c, "submissions:read");
  return c.json({ data: await v1GetSubmission(c.env, c.get("apiKey"), c.req.param("id"), apiOrigin(c)) });
});

v1Routes.post("/submissions", async (c) => {
  need(c, "submissions:write");
  const parsed = createSubmissionSchema.safeParse(await readJson(c.req.raw));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    throw v1Error(400, "bad_request", `${where}${issue?.message ?? "Invalid request body."}`);
  }
  const data = await createV1Submission(c.env, c.get("apiKey"), parsed.data, c.req.raw);
  return c.json({ data }, 201);
});

// A catch-all route rather than notFound(): a sub-app's notFound handler is not used once it is mounted.
v1Routes.all("*", () => {
  throw v1Error(404, "not_found", "Not found.");
});
v1Routes.onError((err, c) => {
  if (err instanceof V1Failure) return errorResponse(c, err);
  console.error("v1 api error", err instanceof Error ? err.message : String(err));
  return errorResponse(c, v1Error(500, "server_error", "Something went wrong on our side. Please try again."));
});
