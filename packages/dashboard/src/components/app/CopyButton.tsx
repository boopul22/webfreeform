import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for plain-http LAN testing, where the async clipboard API is unavailable.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** Both states share one grid cell, so the button never changes width (shift audit P1-8). */
const SWAP = "col-start-1 row-start-1 transition-[opacity,scale] duration-150 ease-(--ease-out)";

/**
 * Copy to clipboard. The button itself is the feedback (icon crossfades to a check, label to "Copied");
 * icon-only buttons also confirm with one toast that updates in place instead of stacking.
 */
export function CopyButton({
  value,
  label = "Copy",
  variant = "secondary",
  iconOnly = false,
  size = "xs",
}: {
  value: string;
  label?: string;
  variant?: "secondary" | "ghost";
  /** Icon button; `label` becomes its accessible name. */
  iconOnly?: boolean;
  /** `xs` (28) in headers and toolbars, `default` (36) next to a form input. */
  size?: "xs" | "default";
}) {
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <>
    <Button
      type="button"
      size={iconOnly ? (size === "default" ? "icon" : "iconXs") : size}
      variant={variant}
      className={variant === "secondary" ? "bg-carbon" : undefined}
      aria-label={iconOnly ? label : undefined}
      onClick={async () => {
        if (await copyText(value)) {
          setDone(true);
          if (iconOnly) toast.success("Copied to clipboard", { id: "copy" });
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setDone(false), 1500);
        } else toast.error("Could not copy. Select the text and copy it manually.", { id: "copy" });
      }}
    >
      <span className="grid" aria-hidden="true">
        <Copy className={cn(SWAP, done && "scale-80 opacity-0")} />
        <Check className={cn(SWAP, !done && "scale-80 opacity-0")} />
      </span>
      {!iconOnly && (
        <span className="grid">
          <span className={cn("col-start-1 row-start-1", done && "invisible")}>{label}</span>
          <span className={cn("col-start-1 row-start-1", !done && "invisible")}>Copied</span>
        </span>
      )}
    </Button>
    <span className="sr-only" aria-live="polite">
      {done ? "Copied" : ""}
    </span>
    </>
  );
}
