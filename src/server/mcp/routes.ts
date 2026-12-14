import { Hono } from "hono";
import { hasScope, keysInQuery, revokeLeakedKey } from "../apikeys";
import { resourceMetadataUrl } from "../oauth/core";
import { requireMcpAuth } from "../v1/auth";
import { apiOrigin, V1Failure, type V1Context, type V1Env } from "../v1/http";
import { findTool, toolsForKey } from "./tools";
import { AppError } from "../app/errors";

/**
 * Remote MCP server (W1-A). Mounted at /mcp on the API host in src/worker.ts, CORS like /v1.
 * Streamable HTTP transport, stateless and JSON only: every request is one POST carrying one JSON-RPC message and
 * gets one JSON response (no SSE stream, no sessions). GET and DELETE answer 405.
 * Auth is the /v1 API key (Bearer only, scopes, form restrictions, burst + hourly limits): one POST counts as one
 * API request. An OAuth access token (src/server/oauth) works too and behaves like a key. A 401 carries
 * WWW-Authenticate with resource_metadata (RFC 9728), which is how MCP clients find the OAuth sign-in.
 * Docs: src/content/docs/reference/mcp-server.md.
 */

export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
export const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

const MAX_BODY_BYTES = 1_000_000;

export const RPC = { parseError: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internalError: -32603 } as const;
/** Server-defined code for HTTP-level refusals (auth, plan, rate limit). */
const RPC_REFUSED = -32001;

const INSTRUCTIONS =
  "WebfreeForm is a form backend: a website's form posts to it and submissions are emailed and stored. " +
  "To add a form to a site: create_form (or pick one from list_forms), then get_form_code for the site's framework, " +
  "put the code in the site, and set allowed_domains with update_form. Recipients must be verified emails " +
  "(list_recipient_emails, add_recipient_email). Only a person can verify an email: after add_recipient_email, " +
  "show the user its message_for_user and wait for them to confirm. To read what came in: list_submissions, search_submissions, " +
  "get_submission. Ids: forms frm_..., submissions sub_... Times are UTC, ISO 8601. Lists are newest first; pass " +
  "next_cursor as cursor for older items.";

type Id = string | number | null;
type RpcResponse = { jsonrpc: "2.0"; id: Id; result: unknown } | { jsonrpc: "2.0"; id: Id; error: { code: number; message: string; data?: unknown } };

const ok = (id: Id, result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, message: string, data?: unknown): RpcResponse => ({
  jsonrpc: "2.0",
  id,
  error: data === undefined ? { code, message } : { code, message, data },
});

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const validId = (v: unknown): v is string | number => typeof v === "string" || (typeof v === "number" && Number.isFinite(v));

function toolResult(value: Record<string, unknown>) {
  return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
}
const toolError = (message: string) => ({ content: [{ type: "text", text: message }], isError: true });

async function callTool(c: V1Context, id: Id, params: Record<string, unknown>): Promise<RpcResponse> {
  const name = params.name;
  if (typeof name !== "string") return fail(id, RPC.invalidParams, "params.name must be a tool name.");
  const tool = findTool(name);
  if (!tool) return fail(id, RPC.invalidParams, `Unknown tool: ${name.slice(0, 100)}`);
  const key = c.get("apiKey");
  if (!hasScope(key, tool.scope)) return ok(id, toolError(`This API key or connection does not have the ${tool.scope} permission, so it cannot use ${tool.name}.`));
  const rawArgs = params.arguments ?? {};
  if (!isObject(rawArgs)) return fail(id, RPC.invalidParams, "params.arguments must be an object.");
  // Argument mistakes go back as tool errors, so the assistant can read them and try again.
  const parsed = tool.args.safeParse(rawArgs);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    return ok(id, toolError(`Invalid arguments. ${where}${issue?.message ?? "Check the input schema."}`));
  }
  try {
    const value = await tool.run({ env: c.env, key, req: c.req.raw, origin: apiOrigin(c) }, parsed.data as never);
    return ok(id, toolResult(value));
  } catch (err) {
    if (err instanceof AppError) {
      // Dashboard functions (form set-up tools) explain refusals in plain words; pass them on to the assistant.
      return ok(id, toolError(err.field ? `${err.message} (${err.field})` : err.message));
    }
    if (err instanceof V1Failure) {
      const retry = err.retryAfter !== undefined ? ` Try again in ${Math.max(1, Math.ceil(err.retryAfter))} seconds.` : "";
      return ok(id, toolError(`${err.message}${retry}`));
    }
    console.error("mcp tool error", tool.name, err instanceof Error ? err.message : String(err));
    return ok(id, toolError("Something went wrong on our side. Please try again."));
  }
}

/** One JSON-RPC message. Returns null for notifications and client responses (HTTP 202, no body). */
export async function handleMessage(c: V1Context, msg: unknown): Promise<RpcResponse | null> {
  if (!isObject(msg)) return fail(null, RPC.invalidRequest, "Invalid request: expected a JSON-RPC 2.0 object.");
  const hasId = "id" in msg;
  const id: Id = validId(msg.id) ? msg.id : null;
  if (msg.jsonrpc !== "2.0") return fail(id, RPC.invalidRequest, 'Invalid request: jsonrpc must be "2.0".');
  if (typeof msg.method !== "string") {
    // A response to a server request. This server never sends requests, so there is nothing to do.
    if (hasId && ("result" in msg || "error" in msg)) return null;
    return fail(id, RPC.invalidRequest, "Invalid request: method must be a string.");
  }
  if (!hasId) return null; // notification (notifications/initialized, notifications/cancelled, ...)
  if (!validId(msg.id)) return fail(null, RPC.invalidRequest, "Invalid request: id must be a string or a number.");
  const params = msg.params ?? {};
  if (!isObject(params)) return fail(id, RPC.invalidParams, "params must be an object.");

  switch (msg.method) {
    case "initialize": {
      const asked = params.protocolVersion;
      const protocolVersion = (SUPPORTED_PROTOCOL_VERSIONS as readonly unknown[]).includes(asked) ? (asked as string) : LATEST_PROTOCOL_VERSION;
      return ok(id, {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "webfreeform", title: "WebfreeForm", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: toolsForKey(c.get("apiKey")) });
    case "tools/call":
      return callTool(c, id, params);
    default:
      return fail(id, RPC.methodNotFound, `Method not found: ${msg.method.slice(0, 100)}`);
  }
}

/** RFC 6750 + RFC 9728 challenge: points MCP clients at the protected resource metadata, and from there to OAuth. */
const challenge = (c: V1Context, invalidToken: boolean) =>
  `Bearer realm="mcp", resource_metadata="${resourceMetadataUrl(c.env, c.req.raw)}"${invalidToken ? ', error="invalid_token"' : ""}`;

const rpcJson = (c: V1Context, body: RpcResponse, status: 200 | 400 | 413 | 415 = 200) => c.json(body, status);

export const mcpRoutes = new Hono<V1Env>();

mcpRoutes.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});

// GET (server-sent event stream) and DELETE (end session) are not offered: stateless, JSON responses only.
// A key in the URL is still revoked, as on /v1.
const notAllowed = async (c: V1Context) => {
  const leaked = keysInQuery(new URL(c.req.url).search);
  if (leaked.length > 0) {
    const now = Date.now();
    await Promise.all(leaked.map((k) => revokeLeakedKey(c.env, k, now)));
    c.header("WWW-Authenticate", challenge(c, true));
    return c.json(fail(null, RPC_REFUSED, "This API key was sent in the URL, so it has been revoked. Create a new key and send it in the Authorization header."), 401);
  }
  c.header("Allow", "POST");
  return c.json(fail(null, RPC.invalidRequest, "Method not allowed. Send JSON-RPC messages with POST."), 405);
};
mcpRoutes.get("/", notAllowed);
mcpRoutes.delete("/", notAllowed);

mcpRoutes.post("/", requireMcpAuth, async (c) => {
  const version = c.req.header("mcp-protocol-version");
  if (version !== undefined && !(SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(version)) {
    return rpcJson(c, fail(null, RPC.invalidRequest, `Unsupported MCP-Protocol-Version. Supported: ${SUPPORTED_PROTOCOL_VERSIONS.join(", ")}.`), 400);
  }
  const type = (c.req.header("content-type") ?? "").toLowerCase();
  if (!type.includes("application/json")) return rpcJson(c, fail(null, RPC.invalidRequest, "Send a JSON body with Content-Type: application/json."), 415);
  const declared = Number(c.req.header("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return rpcJson(c, fail(null, RPC.invalidRequest, "Request body is too large."), 413);
  const buf = await c.req.arrayBuffer();
  if (buf.byteLength > MAX_BODY_BYTES) return rpcJson(c, fail(null, RPC.invalidRequest, "Request body is too large."), 413);

  let msg: unknown;
  try {
    msg = JSON.parse(new TextDecoder().decode(buf));
  } catch {
    return rpcJson(c, fail(null, RPC.parseError, "Parse error: the body is not valid JSON."), 400);
  }
  // Batches were dropped from MCP in 2025-06-18; one message per request also keeps one request per rate-limit count.
  if (Array.isArray(msg)) return rpcJson(c, fail(null, RPC.invalidRequest, "Batch requests are not supported. Send one JSON-RPC message per request."), 400);

  const res = await handleMessage(c, msg);
  if (res === null) return c.body(null, 202);
  return rpcJson(c, res);
});

mcpRoutes.all("*", (c) => {
  c.header("Allow", "POST");
  return c.json(fail(null, RPC.invalidRequest, "Method not allowed. Send JSON-RPC messages with POST."), 405);
});

// Auth, plan and rate-limit refusals from requireApiKey keep their HTTP status, with a JSON-RPC error body.
mcpRoutes.onError((err, c) => {
  if (err instanceof V1Failure) {
    if (err.retryAfter !== undefined) c.header("Retry-After", String(Math.max(1, Math.ceil(err.retryAfter))));
    if (err.status === 401) c.header("WWW-Authenticate", challenge(c, !!c.req.header("authorization")));
    return c.json(fail(null, RPC_REFUSED, err.message, { code: err.code }), err.status);
  }
  console.error("mcp error", err instanceof Error ? err.message : String(err));
  return c.json(fail(null, RPC.internalError, "Something went wrong on our side. Please try again."), 500);
});
