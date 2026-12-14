import { KeyRound } from "lucide-react";
import { useEffect, useRef } from "react";
import { CopyButton } from "../app/CopyButton";
import { Button } from "../ui/button";

/**
 * The new key, shown once. It lives only in this component's props (never in the query cache) and is gone as
 * soon as the owner presses Done.
 */
export function KeyReveal({ name, value, onDone }: { name: string; value: string; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="region"
      aria-labelledby="key-reveal-title"
      className="wff-float-in space-y-4 rounded-[8px] p-4 shadow-card outline-none"
    >
      <div className="flex items-start gap-3">
        <span className="icon-line text-soft-lime [&_svg]:size-4" aria-hidden="true">
          <KeyRound />
        </span>
        <div className="min-w-0">
          <h3 id="key-reveal-title" className="text-sm/5 font-[590] text-paper">
            Copy your new key
          </h3>
          <p className="mt-1 text-[13px]/5 text-fog">
            This is the only time you&apos;ll see &quot;<span dir="auto">{name}</span>&quot;. Store it with your server&apos;s secrets, such as an environment variable.
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="key-reveal-value" className="sr-only">
          API key
        </label>
        <input
          id="key-reveal-value"
          readOnly
          value={value}
          spellCheck={false}
          autoComplete="off"
          onFocus={(e) => e.currentTarget.select()}
          className="h-9 min-w-0 flex-1 rounded-[6px] border border-white/[0.08] bg-void px-3 font-mono text-[13px] text-bone focus:border-mist focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soft-lime/60 max-sm:h-11"
        />
        <CopyButton value={value} label="Copy key" size="default" />
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
