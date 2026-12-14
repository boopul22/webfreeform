import { ExternalLink, FileSpreadsheet, History, KeyRound, KeySquare, Link2, MoreHorizontal, Pencil, Rows3, Send, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import type { IntegrationSummary } from "../../lib/api";
import { fmtRelative } from "../../lib/utils";
import { Badge, StatusText } from "../ui/badge";
import { Button } from "../ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { Switch } from "../ui/switch";
import { integrationDetail, integrationLabel, isPending, TYPE_NAME } from "./meta";

export type ItemAction = "test" | "rotate" | "url" | "rename" | "sheet" | "pick" | "format" | "open" | "code" | "log" | "delete";

function State({ i, available }: { i: IntegrationSummary; available: boolean }) {
  if (isPending(i))
    return (
      <Badge variant="warning" dot>
        {i.type === "telegram" ? "Waiting for code" : "Pick a spreadsheet"}
      </Badge>
    );
  if (!available) return <StatusText tone="off">Paused</StatusText>;
  if (i.disabledReason)
    return (
      <Badge variant="danger" dot>
        Switched off
      </Badge>
    );
  return i.enabled ? <StatusText>On</StatusText> : <StatusText tone="off">Off</StatusText>;
}

/** One connected integration: label, where it goes, state, an on/off switch and a menu of actions. */
export function IntegrationItem({
  i,
  available,
  busy,
  onToggle,
  onAction,
}: {
  i: IntegrationSummary;
  available: boolean;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onAction: (a: ItemAction) => void;
}) {
  const label = integrationLabel(i);
  const detail = integrationDetail(i);
  const pending = isPending(i);
  const switchId = `int-switch-${i.id}`;
  const items: { a: ItemAction; label: string; icon: ReactNode; show: boolean; danger?: boolean }[] = [
    { a: "test", label: "Send test", icon: <Send />, show: !pending && available },
    { a: "open", label: "Open spreadsheet", icon: <ExternalLink />, show: i.type === "google_sheets" && !pending && !!i.display.link },
    { a: "format", label: "Row format", icon: <Rows3 />, show: i.type === "google_sheets" && !pending && available },
    { a: "pick", label: pending ? "Choose spreadsheet" : "Change spreadsheet", icon: <FileSpreadsheet />, show: i.type === "google_sheets" && available },
    { a: "sheet", label: "Change sheet (tab)", icon: <Pencil />, show: i.type === "google_sheets" && !pending && available },
    { a: "code", label: "Enter code", icon: <KeySquare />, show: i.type === "telegram" && pending && available },
    { a: "url", label: "Change URL", icon: <Link2 />, show: i.type === "webhook" || i.type === "slack" || i.type === "discord" },
    { a: "rotate", label: "New signing secret", icon: <KeyRound />, show: i.type === "webhook" },
    { a: "rename", label: "Rename", icon: <Pencil />, show: !pending },
    { a: "log", label: "View deliveries", icon: <History />, show: !pending },
  ];

  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3 pl-11 max-sm:pl-0">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <label htmlFor={switchId} className="min-w-0 truncate text-sm/5 font-[510] text-bone">
            {label}
          </label>
          <State i={i} available={available} />
        </div>
        {detail && <p className="truncate text-[13px]/5 text-fog">{detail}</p>}
        {i.disabledReason && <p className="mt-0.5 text-[13px]/5 text-soft-red">{i.disabledReason} Fix it, then switch it back on.</p>}
        {!i.disabledReason && i.enabled && i.failureCount > 0 && (
          <p className="mt-0.5 text-[13px]/5 text-soft-amber">
            {i.failureCount === 1 ? "The last delivery failed" : `The last ${i.failureCount} deliveries failed`}
            {i.lastFailureAt ? ` (${fmtRelative(i.lastFailureAt).toLowerCase()})` : ""}.
          </p>
        )}
      </div>
      <div className="flex items-center gap-1">
        <Switch
          id={switchId}
          checked={i.enabled}
          disabled={busy || pending || (!available && !i.enabled)}
          onCheckedChange={onToggle}
          aria-label={`Send submissions to ${TYPE_NAME[i.type]}: ${label}`}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="iconSm" className="max-md:size-11" aria-label={`More actions for ${label}`}>
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {items
              .filter((x) => x.show)
              .map((x) => (
                <DropdownMenuItem key={x.a} onSelect={() => onAction(x.a)}>
                  <span aria-hidden="true" className="inline-flex">
                    {x.icon}
                  </span>
                  {x.label}
                </DropdownMenuItem>
              ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="danger" onSelect={() => onAction("delete")}>
              <Trash2 aria-hidden="true" /> Remove
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
