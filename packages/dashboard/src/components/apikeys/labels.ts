import type { ApiScope } from "../../lib/api";

export const SCOPE_LABEL: Record<ApiScope, string> = {
  "submissions:read": "Read submissions",
  "forms:read": "Read forms",
  "forms:write": "Manage forms",
  "submissions:write": "Create submissions",
};

export const SCOPE_HELP: Record<ApiScope, string> = {
  "submissions:read": "List submissions and fetch one by its ID.",
  "forms:read": "List your forms with their submission totals.",
  "forms:write": "Create forms and change their settings, linked emails and integrations. Can't delete forms. Used by the MCP server.",
  "submissions:write": "Send submissions from your server. Spam checks and your monthly limit still apply.",
};

/** Docs page for the REST API (src/content/docs/reference/submissions-api.md). */
export const API_DOCS_PATH = "/docs/reference/submissions-api";

/** Docs page for the MCP server (src/content/docs/reference/mcp-server.md). */
export const MCP_DOCS_PATH = "/docs/reference/mcp-server";
