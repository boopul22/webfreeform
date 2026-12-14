import { Inbox } from "lucide-react";
import { cn } from "../../lib/utils";

/**
 * Shown wherever we email a link. webfreeform.com is a new sending domain, so some inboxes
 * still file our mail as spam until it builds reputation. A quiet neutral note (not a warning) for an optional step.
 */
export function SpamHint({ className, who = "you" }: { className?: string; who?: "you" | "them" }) {
  const subject = who === "you" ? "your" : "their";
  return (
    <div className={cn("flex gap-3 rounded-[8px] bg-white/[0.03] p-3 text-left text-sm/5 text-mist shadow-card", className)}>
      <span className="icon-line text-fog" aria-hidden="true">
        <Inbox className="size-4" />
      </span>
      <p>
        <strong className="font-[590] text-paper">Not in {subject} inbox?</strong> Check the <strong className="font-[590] text-paper">Spam</strong> or{" "}
        <strong className="font-[590] text-paper">Junk</strong> folder. If it is there, mark it as <em>Not spam</em> so future emails arrive in the inbox. It can
        take a minute to arrive.
      </p>
    </div>
  );
}
