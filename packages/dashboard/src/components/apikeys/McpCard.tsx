import { ArrowRight, Bot } from "lucide-react";
import { Link } from "react-router";
import { SectionCard } from "../app/Status";
import { Button } from "../ui/button";

/** Pointer from the API keys page to the MCP server page (pages/Mcp.tsx, at /ai: /mcp itself is the MCP endpoint on every host), where the setup prompts live. */
export function McpCard() {
  return (
    <SectionCard
      title="Use with AI assistants"
      description="Connect Claude, Codex, Cursor, VS Code or OpenCode to your forms over MCP. Most assistants sign in through the browser, so you don't need a key. An API key works too."
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="secondary">
          <Link to="/ai">
            <Bot aria-hidden="true" /> Set up the MCP server <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </SectionCard>
  );
}
