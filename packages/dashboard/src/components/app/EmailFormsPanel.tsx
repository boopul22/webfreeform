import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api, errorMessage, type BulkEmailFormsResult, type EmailFormUsage } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Skeleton } from "../ui/skeleton";
import { SwapLabel } from "../ui/badge";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const host = (url: string | null) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** Why a row can't be changed from here (null = it can). */
function lockOf(f: EmailFormUsage, limit: number): string | null {
  if (!f.linked && f.recipientCount >= limit) return `Full · ${f.recipientCount} of ${limit}`;
  if (f.linked && f.delivery === "to" && f.recipientCount === 1) return "Only recipient";
  return null;
}

/**
 * Bulk "which forms send to this email" for one linked email (Emails page). Every form is listed, ticked when
 * it already sends here; Save adds the email to the newly ticked forms and takes it off the unticked ones in one
 * request. Full forms and forms where this is the only recipient are shown but locked, with the reason.
 */
export function EmailFormsPanel({ id, email, onDone }: { id: string; email: string; onDone: (changed: boolean) => void }) {
  const q = useQuery({ queryKey: ["email-forms", id], queryFn: () => api.emails.forms(id) });
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const forms = q.data?.forms;
  const limit = q.data?.recipientsPerForm ?? 1;
  useEffect(() => {
    if (forms && !picked) setPicked(new Set(forms.filter((f) => f.linked).map((f) => f.id)));
  }, [forms, picked]);

  const { add, remove, editable } = useMemo(() => {
    const list = forms ?? [];
    const sel = picked ?? new Set<string>();
    return {
      add: list.filter((f) => !f.linked && sel.has(f.id)).map((f) => f.id),
      remove: list.filter((f) => f.linked && !sel.has(f.id)).map((f) => f.id),
      editable: list.filter((f) => !lockOf(f, limit)),
    };
  }, [forms, picked, limit]);

  const allOn = editable.length > 0 && editable.every((f) => picked?.has(f.id));
  const someOn = editable.some((f) => picked?.has(f.id));
  const allRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = someOn && !allOn;
  }, [someOn, allOn]);

  const save = useMutation({
    mutationFn: () => api.emails.setForms(id, { add, remove }),
    onSuccess: (res: BulkEmailFormsResult) => {
      const done = [
        res.added.length ? `added to ${plural(res.added.length, "form")}` : null,
        res.removed.length ? `removed from ${plural(res.removed.length, "form")}` : null,
      ].filter(Boolean);
      if (done.length) toast.success(`${email} ${done.join(" and ")}`);
      if (res.skipped.length) {
        const names = res.skipped.map((s) => s.name ?? "a deleted form").join(", ");
        const why = res.skipped.every((s) => s.reason === "limit")
          ? "They already have as many recipients as your plan allows."
          : res.skipped.every((s) => s.reason === "last_recipient")
            ? "Each form needs at least one To recipient."
            : "Some were full, needed this email as their only To recipient, or were deleted.";
        toast.warning(`Skipped ${plural(res.skipped.length, "form")}: ${names}`, { description: why, duration: 9000 });
      }
      onDone(res.added.length + res.removed.length > 0);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const toggle = (fid: string, on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      if (on) n.add(fid);
      else n.delete(fid);
      return n;
    });
  const toggleAll = (on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      for (const f of editable) on ? n.add(f.id) : n.delete(f.id);
      return n;
    });

  const changes = add.length + remove.length;
  const summary =
    changes === 0
      ? "No changes yet"
      : [add.length ? `Add to ${plural(add.length, "form")}` : null, remove.length ? `remove from ${plural(remove.length, "form")}` : null]
          .filter(Boolean)
          .join(", ")
          .replace(/^r/, "R");
  const ROW = "flex min-h-10 items-center gap-3 px-3 py-2 text-sm/5 pointer-coarse:min-h-11";

  return (
    <div
      role="group"
      aria-label={`Forms that send to ${email}`}
      className="wff-float-in mt-3 rounded-[8px] p-3 shadow-card"
      onKeyDown={(ev) => {
        if (ev.key === "Escape" && !save.isPending) {
          ev.preventDefault();
          onDone(false);
        }
      }}
    >
      <p className="text-[13px]/5 text-mist">
        <span className="font-[590] text-paper">Choose forms.</span> Ticked forms send their submissions to this email. Your plan allows{" "}
        {plural(limit, "recipient")} per form.
      </p>

      {q.isError ? (
        <p className="mt-3 text-[13px]/5 text-soft-red">{errorMessage(q.error)}</p>
      ) : !forms || !picked ? (
        <ul className="mt-3 divide-y divide-white/[0.06] overflow-hidden rounded-[8px] shadow-card" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className={ROW}>
              <Skeleton className="size-4 shrink-0" />
              <Skeleton className="h-3.5 w-48 max-w-[60%]" />
            </li>
          ))}
        </ul>
      ) : forms.length === 0 ? (
        <p className="mt-3 text-[13px]/5 text-fog">You have no forms yet.</p>
      ) : (
        <div className="mt-3 overflow-hidden rounded-[8px] shadow-card">
          <label className={cn(ROW, "cursor-pointer border-b border-white/[0.06] bg-white/[0.02] font-[510] text-bone hover:bg-white/[0.04]")}>
            <Checkbox
              ref={allRef}
              className="shrink-0"
              checked={allOn}
              disabled={editable.length === 0 || save.isPending}
              onChange={(ev) => toggleAll(ev.target.checked)}
            />
            <span className="flex-1">Select all</span>
            <span className="text-[12.5px] font-normal tabular-nums text-fog">
              {picked.size} of {forms.length}
            </span>
          </label>
          <ul className="max-h-[min(55vh,420px)] divide-y divide-white/[0.06] overflow-y-auto overscroll-contain">
            {forms.map((f) => {
              const lock = lockOf(f, limit);
              const cid = `ef-${id}-${f.id}`;
              const site = host(f.website);
              const note = lock ?? (f.unsubscribed ? "Unsubscribed" : f.linked && f.delivery !== "to" ? f.delivery?.toUpperCase() : null);
              return (
                <li key={f.id}>
                  <label
                    htmlFor={cid}
                    className={cn(
                      ROW,
                      "transition-colors duration-150 ease-[ease]",
                      lock ? "cursor-not-allowed text-ash" : "cursor-pointer text-mist hover:bg-white/[0.03] active:bg-white/[0.05]",
                    )}
                  >
                    <Checkbox
                      id={cid}
                      className="shrink-0"
                      checked={picked.has(f.id)}
                      disabled={!!lock || save.isPending}
                      onChange={(ev) => toggle(f.id, ev.target.checked)}
                    />
                    <span className="min-w-0 flex-1 truncate" dir="auto" title={f.name}>
                      <span className={lock ? "text-ash" : "text-bone"}>{f.name}</span>
                      {site && <span className="ml-2 text-[12.5px] text-fog max-sm:hidden">{site}</span>}
                    </span>
                    {note && <span className="shrink-0 text-[12.5px] text-fog">{note}</span>}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {forms && forms.length > 0 && forms.every((f) => f.linked || f.recipientCount >= limit) && forms.some((f) => !f.linked) && (
        <p className="mt-2 text-[12.5px]/5 text-fog">
          The rest already have {plural(limit, "recipient")}. To add this email there, take another one off first.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <span className="me-auto text-[12.5px] text-fog" aria-live="polite">
          {summary}
        </span>
        <Button size="sm" variant="secondary" disabled={save.isPending} onClick={() => onDone(false)}>
          Cancel
        </Button>
        <Button size="sm" disabled={changes === 0 || save.isPending} onClick={() => save.mutate()}>
          <SwapLabel labels={["Save", "Saving…"]} active={save.isPending ? 1 : 0} />
        </Button>
      </div>
    </div>
  );
}
