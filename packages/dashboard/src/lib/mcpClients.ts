/**
 * MCP client setup: one entry per AI assistant, with a ready-to-paste prompt (the assistant sets itself up) and
 * the manual steps. Two ways to sign in: OAuth (the assistant opens a browser, you approve in WebfreeForm) or an
 * API key (for clients or scripts that can't do OAuth). Formats checked against each client's docs, December 2026.
 */
import { API_ORIGIN, siteUrl } from "./site";

export const MCP_URL = `${API_ORIGIN}/mcp`;
export const MCP_NAME = "webfreeform";
export const MCP_DOCS_PATH = "/docs/reference/mcp-server";
export const KEY_ENV = "WEBFREEFORM_API_KEY";

export type McpAuth = "oauth" | "key";

export interface McpStep {
  /** What to do, one short sentence. */
  text: string;
  /** Optional command or config to copy. */
  code?: string;
  /** Label above the code (file name or "Terminal"). */
  where?: string;
}

export interface McpClient {
  id: string;
  name: string;
  /** Short line under the name in the picker. */
  kind: string;
  /** False when the client cannot send an API key header (claude.ai connectors): OAuth only. */
  keySupported: boolean;
  /** False when there is nothing to paste a prompt into (a settings screen only). */
  promptSupported: boolean;
  steps: (auth: McpAuth, url: string) => McpStep[];
}

const json = (v: unknown) => JSON.stringify(v, null, 2);
const bearer = "Bearer YOUR_API_KEY";

export const MCP_CLIENTS: McpClient[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    kind: "Terminal",
    keySupported: true,
    promptSupported: true,
    steps: (auth, url) =>
      auth === "oauth"
        ? [
            { text: "Add the server.", where: "Terminal", code: `claude mcp add --transport http ${MCP_NAME} ${url}` },
            { text: "In Claude Code, type /mcp, choose webfreeform and pick Authenticate. Approve access in the browser tab that opens." },
          ]
        : [{ text: "Add the server with your key.", where: "Terminal", code: `claude mcp add --transport http ${MCP_NAME} ${url} --header "Authorization: ${bearer}"` }],
  },
  {
    id: "codex",
    name: "Codex",
    kind: "CLI and app",
    keySupported: true,
    promptSupported: true,
    steps: (auth, url) =>
      auth === "oauth"
        ? [
            { text: "Add the server to your Codex config.", where: "~/.codex/config.toml", code: `[mcp_servers.${MCP_NAME}]\nurl = "${url}"` },
            { text: "Sign in. Approve access in the browser tab that opens.", where: "Terminal", code: `codex mcp login ${MCP_NAME}` },
          ]
        : [
            { text: "Add the server to your Codex config.", where: "~/.codex/config.toml", code: `[mcp_servers.${MCP_NAME}]\nurl = "${url}"\nbearer_token_env_var = "${KEY_ENV}"` },
            { text: "Put your key in that environment variable, then start a new Codex session.", where: "Terminal", code: `export ${KEY_ENV}="YOUR_API_KEY"` },
          ],
  },
  {
    id: "opencode",
    name: "OpenCode",
    kind: "Terminal",
    keySupported: true,
    promptSupported: true,
    steps: (auth, url) =>
      auth === "oauth"
        ? [
            {
              text: "Add the server to your OpenCode config.",
              where: "opencode.json",
              code: json({ $schema: "https://opencode.ai/config.json", mcp: { [MCP_NAME]: { type: "remote", url, enabled: true } } }),
            },
            { text: "Sign in. Approve access in the browser tab that opens.", where: "Terminal", code: `opencode mcp auth ${MCP_NAME}` },
          ]
        : [
            {
              text: "Add the server with your key. oauth: false tells OpenCode not to try signing in.",
              where: "opencode.json",
              code: json({
                $schema: "https://opencode.ai/config.json",
                mcp: { [MCP_NAME]: { type: "remote", url, enabled: true, oauth: false, headers: { Authorization: bearer } } },
              }),
            },
          ],
  },
  {
    id: "cursor",
    name: "Cursor",
    kind: "Editor",
    keySupported: true,
    promptSupported: true,
    steps: (auth, url) =>
      auth === "oauth"
        ? [
            { text: "Add the server.", where: "~/.cursor/mcp.json", code: json({ mcpServers: { [MCP_NAME]: { url } } }) },
            { text: "Open Cursor Settings, then MCP. Next to webfreeform, click Connect and approve access in the browser." },
          ]
        : [{ text: "Add the server with your key.", where: "~/.cursor/mcp.json", code: json({ mcpServers: { [MCP_NAME]: { url, headers: { Authorization: bearer } } } }) }],
  },
  {
    id: "vscode",
    name: "VS Code",
    kind: "Editor with Copilot",
    keySupported: true,
    promptSupported: true,
    steps: (auth, url) =>
      auth === "oauth"
        ? [
            { text: "Add the server to your workspace.", where: ".vscode/mcp.json", code: json({ servers: { [MCP_NAME]: { type: "http", url } } }) },
            { text: "Click Start above the server in mcp.json. VS Code asks you to sign in; approve access in the browser." },
          ]
        : [
            {
              text: "Add the server. VS Code asks for the key once and stores it securely.",
              where: ".vscode/mcp.json",
              code: json({
                inputs: [{ type: "promptString", id: "webfreeform-key", description: "WebfreeForm API key", password: true }],
                servers: { [MCP_NAME]: { type: "http", url, headers: { Authorization: "Bearer ${input:webfreeform-key}" } } },
              }),
            },
          ],
  },
  {
    id: "claude",
    name: "Claude app",
    kind: "claude.ai and desktop",
    keySupported: false,
    promptSupported: false,
    steps: (_auth, url) => [
      { text: "In Claude, open Settings, then Connectors, and click Add custom connector." },
      { text: "Name it WebfreeForm and paste the server URL. Leave the OAuth client fields empty.", where: "Server URL", code: url },
      { text: "Click Connect and approve access in WebfreeForm. Then turn the connector on in a chat from the tools menu." },
    ],
  },
];

/**
 * The prompt a user pastes into their coding assistant. It carries the exact steps, so the assistant can set itself
 * up, and asks it to check the result with list_forms. Never contains a real key.
 */
export function setupPrompt(client: McpClient, auth: McpAuth, url = MCP_URL): string {
  const steps = client.steps(auth, url);
  const lines = [
    `Set up the WebfreeForm MCP server in ${client.name} for me.`,
    "",
    `- Server name: ${MCP_NAME}`,
    `- URL: ${url} (remote, Streamable HTTP)`,
    auth === "oauth"
      ? "- Sign-in: OAuth. Don't ask me for an API key. When a browser window opens, I'll approve access."
      : `- Sign-in: API key, sent as "Authorization: Bearer <key>". Don't ask me to paste the key into this chat; leave YOUR_API_KEY for me to fill in, or use the ${KEY_ENV} environment variable where the client supports it.`,
    "",
    "Steps:",
  ];
  steps.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.text}`);
    if (s.code) {
      const lang = s.where?.endsWith(".toml") ? "toml" : s.where?.endsWith(".json") ? "json" : s.where === "Terminal" ? "sh" : "";
      lines.push(s.where === "Terminal" ? "   Run:" : `   In ${s.where}:`, "   ```" + lang, ...s.code.split("\n").map((l) => `   ${l}`), "   ```");
    }
  });
  lines.push(
    `${steps.length + 1}. If a config file already exists, merge this server into it and keep everything else.`,
    `${steps.length + 2}. When it's connected, call the list_forms tool and show me my forms to prove it works.`,
    `${steps.length + 3}. Then tell me what you can do with it: create forms and add them to my site (create_form, get_form_code), set them up (update_form, add_integration) and read submissions.`,
    "",
    "Do the steps you can yourself. For anything only I can do (approving in the browser, typing a command in your own UI, clicking in settings), tell me exactly what to do and wait.",
    'Later, if you add a recipient email with add_recipient_email, tell me: "WebfreeForm has sent you a verification email at <email>. You have to verify it to receive emails." Then wait until I say it\'s done.',
    "If your version uses a different config format, adapt the steps and tell me what you changed. If something fails, show me the exact error and stop.",
    `Docs: ${siteUrl(MCP_DOCS_PATH)}`,
  );
  return lines.join("\n");
}

/** Tools the server offers (src/server/mcp/tools.ts and formTools.ts), with the permission each needs. */
export const MCP_TOOLS = [
  { name: "create_form", text: "Create a form and get its access key.", kind: "Manage" },
  { name: "get_form_code", text: "Ready-to-paste form code for HTML, React, Next.js, Astro, Vue or Svelte.", kind: "Read" },
  { name: "update_form", text: "Redirect, allowed domains, spam protection, captcha, autoresponder, pause.", kind: "Manage" },
  { name: "add_integration", text: "Send submissions to a webhook, Slack or Discord.", kind: "Manage" },
  { name: "add_recipient_email", text: "Link an email to receive submissions. Your assistant asks you to verify it.", kind: "Manage" },
  { name: "list_forms", text: "Your forms with their submission totals.", kind: "Read" },
  { name: "get_form", text: "One form's access key, recipients and settings.", kind: "Read" },
  { name: "list_submissions", text: "Submissions for a form, newest first, filtered by date.", kind: "Read" },
  { name: "search_submissions", text: "Find submissions by a name, email address or word.", kind: "Read" },
  { name: "create_submission", text: "Add a test submission. Spam checks and your limit apply.", kind: "Write" },
] as const;

/** Things to ask once it is connected. */
export const MCP_EXAMPLES = [
  "Add a contact form to this site with WebfreeForm, lock it to our domain and send a test.",
  "Summarise this week's contact form messages and flag anything urgent.",
  "Which leads asked about pricing in the last 30 days? Give me names and emails in a table.",
  "Draft a short reply to the newest submission on my Contact form.",
] as const;
