import { CopyButton } from "./CopyButton";

/** Code with a header bar (label + Copy) so the button never covers the code. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="overflow-hidden rounded-[8px] bg-void shadow-card">
      <div className="flex h-10 items-center justify-between border-b border-white/[0.06] pr-2 pl-4">
        <span className="text-[13px] font-[510] text-fog">{label}</span>
        <CopyButton value={code} label="Copy" variant="ghost" />
      </div>
      <pre aria-label={label} tabIndex={0} className="overflow-x-auto p-4 font-mono text-[13px]/5 text-mist">
        <code>{code}</code>
      </pre>
    </div>
  );
}
