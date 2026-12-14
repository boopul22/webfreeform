import { FileSpreadsheet, Hash, MessageCircle, Send, Webhook } from "lucide-react";
import type { ReactNode } from "react";
import type { IntegrationSummary, IntegrationType } from "../../lib/api";

export interface TypeMeta {
  type: IntegrationType;
  name: string;
  icon: ReactNode;
  description: string;
  /** Docs page for this integration on the main site. */
  doc: string;
  /** Button label for adding one. */
  add: string;
}

export const TYPES: TypeMeta[] = [
  { type: "webhook", name: "Webhook", icon: <Webhook />, description: "Post each submission as signed JSON to your own URL.", doc: "/docs/features/webhooks", add: "Add webhook" },
  { type: "slack", name: "Slack", icon: <Hash />, description: "Post each submission to a Slack channel.", doc: "/docs/integrations/slack", add: "Add Slack" },
  { type: "discord", name: "Discord", icon: <MessageCircle />, description: "Post each submission to a Discord channel.", doc: "/docs/integrations/discord", add: "Add Discord" },
  { type: "telegram", name: "Telegram", icon: <Send />, description: "Send each submission to a Telegram chat, group or channel.", doc: "/docs/integrations/telegram", add: "Connect Telegram" },
  {
    type: "google_sheets",
    name: "Google Sheets",
    icon: <FileSpreadsheet />,
    description: "Add each submission as a new row in a spreadsheet.",
    doc: "/docs/integrations/google-sheets",
    add: "Connect Google Sheets",
  },
];

export const TYPE_NAME: Record<IntegrationType, string> = Object.fromEntries(TYPES.map((t) => [t.type, t.name])) as Record<IntegrationType, string>;

export const isPending = (i: IntegrationSummary) => i.display.pending === "true";

/** One line that tells integrations of the same type apart. Never a secret URL (the server only sends display data). */
export function integrationLabel(i: IntegrationSummary): string {
  if (i.name) return i.name;
  const d = i.display;
  switch (i.type) {
    case "webhook":
      return d.host ?? "Webhook";
    case "slack":
      return d.webhook ? `Slack webhook ${d.webhook}` : "Slack webhook";
    case "discord":
      return d.webhook ? `Discord webhook ${d.webhook.slice(-6)}` : "Discord webhook";
    case "telegram":
      return d.chat ?? "Telegram chat";
    case "google_sheets":
      return d.spreadsheet ?? "Google account connected";
  }
}

/** Secondary line: where it goes. */
export function integrationDetail(i: IntegrationSummary): string | null {
  const d = i.display;
  switch (i.type) {
    case "webhook":
      return i.name ? (d.host ?? null) : null;
    case "slack":
      return "hooks.slack.com";
    case "discord":
      return "discord.com";
    case "telegram":
      return d.chatType ? `${d.chatType === "private" ? "Private chat" : d.chatType === "channel" ? "Channel" : "Group"}` : null;
    case "google_sheets": {
      const format = d.layout ? (d.layout === "summary" ? "All fields in one cell" : "One column per field") : null;
      return [d.sheet ? `Sheet: ${d.sheet}` : null, format].filter(Boolean).join(" · ") || null;
    }
  }
}
