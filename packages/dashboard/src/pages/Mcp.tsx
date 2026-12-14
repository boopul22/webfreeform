import { BookOpen, Check, ChevronDown, ClipboardCopy, KeyRound, LogIn, MessageSquareText, Sparkles } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { CodeBlock } from "../components/app/CodeBlock";
import { CopyButton, copyText } from "../components/app/CopyButton";
import { PageHeader } from "../components/app/States";
import { SectionCard, SettingsColumn } from "../components/app/Status";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { MCP_CLIENTS, MCP_DOCS_PATH, MCP_EXAMPLES, MCP_TOOLS, MCP_URL, setupPrompt, type McpAuth } from "../lib/mcpClients";
import { useMe } from "../lib/queries";
import { siteUrl } from "../lib/site";
import { cn } from "../lib/utils";

const LINK = "text-mist underline-offset-2 transition-colors duration-150 ease-[ease] hover:text-paper hover:underline";

/** Three steps shown at the top: the whole setup at a glance. */
const STEPS = [
  { icon: ClipboardCopy, title: "Copy the prompt", text: "Pick your assistant below." },
  { icon: MessageSquareText, title: "Paste it in", text: "It adds the server for you." },
  { icon: LogIn, title: "Approve access", text: "Sign in and allow it in the browser." },
];

export default function McpPage() {
  const me = useMe();
  // Connections and keys always belong to the signed-in user's own workspace (src/server/oauth/core.ts).
  const inOthersTeam = !!me.data && me.data.workspace.role !== "owner";
  const [clientId, setClientId] = useState(MCP_CLIENTS[0]!.id);
  const [authPick, setAuth] = useState<McpAuth>("oauth");
  const client = MCP_CLIENTS.find((c) => c.id === clientId) ?? MCP_CLIENTS[0]!;
  const auth: McpAuth = client.keySupported ? authPick : "oauth";
  const prompt = setupPrompt(client, auth);
  const steps = client.steps(auth, MCP_URL);
  const [showPrompt, setShowPrompt] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyPrompt = async () => {
    if (await copyText(prompt)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <>
      <PageHeader title="MCP server" badge={<Badge variant="success">New</Badge>} />
      <SettingsColumn>
        <section className="dash-t pb-8">
          <p className="max-w-[60ch] text-[22px]/8 font-[590] tracking-[-0.02em] text-paper">Let your AI assistant add forms to your site and read what comes in.</p>
          <p className="mt-2 max-w-[65ch] text-sm/6 text-fog">
            Connect Claude, Codex, Cursor, VS Code or OpenCode to WebfreeForm. Your coding assistant can create a form, put it on your site, lock it to your
            domain and test it, with no copying of keys. Later, ask it things like &ldquo;who asked about pricing this week?&rdquo; Included on every plan.
          </p>
          <ol className="mt-6 grid gap-3 sm:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="flex gap-3 rounded-[10px] border border-white/[0.06] bg-white/[0.02] p-3.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-soft-lime/[0.08] text-soft-lime">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px]/5 font-[590] text-paper">
                    <span className="text-ash tabular-nums">{i + 1}.</span> {title}
                  </span>
                  <span className="block text-[13px]/5 text-fog">{text}</span>
                </span>
              </li>
            ))}
          </ol>
          {inOthersTeam && (
            <p className="mt-4 max-w-[65ch] text-[13px]/5 text-soft-amber">
              A connection always uses your own workspace, not {me.data?.workspace.name}. To connect this team&apos;s forms, ask its owner to set it up.
            </p>
          )}
        </section>

        <SectionCard title="Connect your assistant" description="Choose the app you use. Copy the prompt and paste it into the assistant, or follow the steps yourself.">
          <div role="radiogroup" aria-label="AI assistant" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {MCP_CLIENTS.map((c) => {
              const on = c.id === client.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setClientId(c.id);
                    setShowPrompt(false);
                  }}
                  className={cn(
                    "flex min-h-14 flex-col items-start justify-center rounded-[10px] border px-3.5 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-soft-lime",
                    on ? "border-soft-lime/40 bg-soft-lime/[0.06]" : "border-white/[0.08] hover:border-white/[0.16] hover:bg-white/[0.02]",
                  )}
                >
                  <span className={cn("flex items-center gap-1.5 text-sm/5 font-[590]", on ? "text-paper" : "text-mist")}>
                    {c.name}
                    {on && <Check className="size-3.5 text-soft-lime" aria-hidden="true" />}
                  </span>
                  <span className="text-[12px]/4 text-fog">{c.kind}</span>
                </button>
              );
            })}
          </div>

          {client.keySupported && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-fog">Sign in with</span>
              <div role="radiogroup" aria-label="Sign in with" className="inline-flex rounded-full border border-white/[0.08] p-0.5">
                {(
                  [
                    ["oauth", "Browser (recommended)", LogIn],
                    ["key", "API key", KeyRound],
                  ] as const
                ).map(([v, label, Icon]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={auth === v}
                    onClick={() => setAuth(v)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-[510] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-soft-lime pointer-coarse:h-10",
                      auth === v ? "bg-white/[0.08] text-paper" : "text-fog hover:text-paper",
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {client.promptSupported ? (
            <div className="rounded-[12px] border border-soft-lime/20 bg-soft-lime/[0.03] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm/5 font-[590] text-paper">
                    <Sparkles className="size-4 text-soft-lime" aria-hidden="true" /> Setup prompt for {client.name}
                  </p>
                  <p className="text-[13px]/5 text-fog">
                    Paste it into {client.name}. It adds the server{auth === "oauth" ? ", opens the sign-in page" : ""} and checks it works.
                  </p>
                </div>
                <Button type="button" onClick={copyPrompt} aria-live="polite">
                  {copied ? <Check aria-hidden="true" /> : <ClipboardCopy aria-hidden="true" />}
                  {copied ? "Copied" : "Copy prompt"}
                </Button>
              </div>
              <button
                type="button"
                onClick={() => setShowPrompt((v) => !v)}
                aria-expanded={showPrompt}
                className="mt-3 inline-flex min-h-8 items-center gap-1 text-[13px] text-fog transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-soft-lime"
              >
                <ChevronDown className={cn("size-3.5 transition-transform duration-150", showPrompt && "rotate-180")} aria-hidden="true" />
                {showPrompt ? "Hide the prompt" : "Show the prompt"}
              </button>
              {showPrompt && (
                <pre tabIndex={0} aria-label="Setup prompt" className="mt-2 max-h-80 overflow-auto rounded-[8px] bg-void p-4 font-mono text-[12.5px]/5 whitespace-pre-wrap text-mist">
                  {prompt}
                </pre>
              )}
            </div>
          ) : (
            <p className="text-[13px]/5 text-fog">{client.name} connects from its settings screen, so there is no prompt to paste. It takes about a minute:</p>
          )}

          <div>
            <p className="mb-3 text-[13px] font-[590] text-mist">{client.promptSupported ? "Or set it up yourself" : "Steps"}</p>
            <ol className="space-y-4">
              {steps.map((s, i) => (
                <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-2">
                  <span className="flex size-6 items-center justify-center rounded-full border border-white/[0.1] text-[12px] text-fog tabular-nums">{i + 1}</span>
                  <div className="min-w-0 space-y-2 pt-0.5">
                    <p className="text-sm/5 text-mist">{s.text}</p>
                    {s.code && <CodeBlock code={s.code} label={s.where ?? "Copy"} />}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {auth === "key" && (
            <p className="max-w-[65ch] text-[13px]/5 text-fog">
              Create a key on the{" "}
              <Link to="/account/api-keys" className={LINK}>
                API keys
              </Link>{" "}
              page and put it where you see YOUR_API_KEY. A key without the Create submissions permission is read-only.
            </p>
          )}
        </SectionCard>

        <SectionCard title="Server URL" description="For any other MCP client. It uses Streamable HTTP and signs in with OAuth, or takes an API key as a Bearer token.">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="mcp-url" className="sr-only">
              MCP server URL
            </label>
            <Input id="mcp-url" readOnly value={MCP_URL} className="font-mono text-sm" autoComplete="off" spellCheck={false} onFocus={(e) => e.currentTarget.select()} />
            <CopyButton value={MCP_URL} label="Copy URL" size="default" />
          </div>
        </SectionCard>

        <SectionCard title="What your assistant can do" description="When you approve a connection you choose its permissions. Assistants can't delete forms. You can disconnect one at any time on the API keys page.">
          <ul className="divide-y divide-white/[0.06] rounded-[10px] border border-white/[0.06]">
            {MCP_TOOLS.map((t) => (
              <li key={t.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <code className="font-mono text-[13px] text-paper">{t.name}</code>
                <Badge variant={t.kind === "Read" ? "neutral" : t.kind === "Manage" ? "success" : "warning"}>{t.kind === "Manage" ? "Manage forms" : t.kind}</Badge>
                <span className="w-full text-[13px]/5 text-fog sm:w-auto sm:flex-1">{t.text}</span>
              </li>
            ))}
          </ul>
        </SectionCard>

        <SectionCard title="Try asking" description="Once it's connected, ask in plain words. Copy one to start.">
          <ul className="grid gap-2 sm:grid-cols-2">
            {MCP_EXAMPLES.map((q) => (
              <li key={q} className="flex items-start justify-between gap-2 rounded-[10px] border border-white/[0.06] bg-white/[0.02] py-2.5 pr-2 pl-3.5">
                <span className="text-[13px]/5 text-mist">{q}</span>
                <CopyButton value={q} label="Copy question" iconOnly variant="ghost" />
              </li>
            ))}
          </ul>
          <a href={siteUrl(MCP_DOCS_PATH)} className={`inline-flex min-h-10 items-center gap-2 text-sm/5 sm:min-h-0 ${LINK}`}>
            <BookOpen className="size-4 text-fog" aria-hidden="true" /> Read the MCP server docs
          </a>
        </SectionCard>
      </SettingsColumn>
    </>
  );
}
