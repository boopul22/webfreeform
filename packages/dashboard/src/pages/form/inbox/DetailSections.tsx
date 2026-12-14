import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Input, Textarea } from "../../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../components/ui/select";
import { api, errorMessage, LEAD_STATUSES, type LeadStatus, type SubmissionDetail, type SubmissionSource } from "../../../lib/api";
import { qk } from "../../../lib/queries";
import { cn, fmtDate, fmtRelative } from "../../../lib/utils";
import { fmtDay, isOverdue, LEAD_LABEL, LeadPill, personName, useAssignees, useInboxAccess } from "./shared";

const H3 = "mb-2 text-[12.5px] font-[510] text-fog";
const NONE = "__none";
const NOTE_MAX = 2000;

function useRefresh(formId: string, id: string) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: qk.submission(formId, id) });
    void qc.invalidateQueries({ queryKey: qk.submissions(formId) });
  };
}

/** Lead status, assignee and follow-up date. Owners and admins edit; members see them read-only. */
export function LeadSection({ formId, s }: { formId: string; s: SubmissionDetail }) {
  const access = useInboxAccess();
  const people = useAssignees();
  const refresh = useRefresh(formId, s.id);
  const save = useMutation({
    mutationFn: (patch: { leadStatus?: LeadStatus | null; assigneeUserId?: string | null; followUpAt?: string | null }) => api.submissions.update(formId, s.id, patch),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: refresh,
  });
  if (!access.leads) return null;
  const assignee = s.assigneeUserId ? people.find((p) => p.userId === s.assigneeUserId) : undefined;
  const overdue = isOverdue(s.followUpAt);

  if (!access.leadsEditable) {
    if (!s.leadStatus && !s.assigneeUserId && !s.followUpAt) return null;
    return (
      <div>
        <h3 className={H3}>Lead</h3>
        <dl className="space-y-1 text-[12.5px] text-fog">
          <Row label="Status">{s.leadStatus ? <LeadPill status={s.leadStatus} /> : "None"}</Row>
          <Row label="Assignee">{s.assigneeUserId ? personName(assignee) : "Unassigned"}</Row>
          <Row label="Follow up">{s.followUpAt ? <span className={cn(overdue && "text-soft-amber")}>{fmtDay(s.followUpAt)}</span> : "Not set"}</Row>
        </dl>
      </div>
    );
  }

  return (
    <div>
      <h3 className={H3}>Lead</h3>
      <div className="grid gap-2.5 sm:grid-cols-3">
        <div>
          <label htmlFor="lead-status" className="mb-1 block text-[12px] text-fog">
            Status
          </label>
          <Select value={s.leadStatus ?? NONE} disabled={save.isPending} onValueChange={(v) => save.mutate({ leadStatus: v === NONE ? null : (v as LeadStatus) })}>
            <SelectTrigger id="lead-status" className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>None</SelectItem>
              {LEAD_STATUSES.map((st) => (
                <SelectItem key={st} value={st}>
                  {LEAD_LABEL[st]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="lead-assignee" className="mb-1 block text-[12px] text-fog">
            Assignee
          </label>
          <Select value={s.assigneeUserId ?? NONE} disabled={save.isPending} onValueChange={(v) => save.mutate({ assigneeUserId: v === NONE ? null : v })}>
            <SelectTrigger id="lead-assignee" className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Unassigned</SelectItem>
              {s.assigneeUserId && !assignee && <SelectItem value={s.assigneeUserId}>Former member</SelectItem>}
              {people.map((p) => (
                <SelectItem key={p.userId} value={p.userId}>
                  <span className="max-w-48 truncate">{personName(p)}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="lead-follow" className="mb-1 block text-[12px] text-fog">
            Follow up{overdue && <span className="text-soft-amber"> (overdue)</span>}
          </label>
          <Input
            id="lead-follow"
            type="date"
            className="h-8"
            disabled={save.isPending}
            defaultValue={s.followUpAt ?? ""}
            key={s.followUpAt ?? ""}
            onBlur={(e) => {
              const v = e.target.value || null;
              if (v !== s.followUpAt) save.mutate({ followUpAt: v });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
          />
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <dt className="w-20 shrink-0">{label}</dt>
      <dd className="min-w-0 text-mist">{children}</dd>
    </div>
  );
}

const SOURCE_ROWS: [keyof SubmissionSource, string][] = [
  ["utm_source", "Source"],
  ["utm_medium", "Medium"],
  ["utm_campaign", "Campaign"],
  ["utm_term", "Term"],
  ["utm_content", "Content"],
  ["referrer", "Referrer"],
];

/** First-touch UTM tags and referrer, as rows for the Details list. */
export function SourceRows({ source }: { source: SubmissionSource | null }) {
  if (!source) {
    return (
      <div className="flex gap-2">
        <dt className="w-20 shrink-0">Source</dt>
        <dd className="text-mist">Direct or unknown</dd>
      </div>
    );
  }
  return (
    <>
      {SOURCE_ROWS.filter(([k]) => source[k]).map(([k, label]) => (
        <div key={k} className="flex gap-2">
          <dt className="w-20 shrink-0">{label}</dt>
          <dd className="min-w-0 truncate text-mist" title={source[k]} dir="auto">
            {source[k]}
          </dd>
        </div>
      ))}
    </>
  );
}

/** Internal notes: everyone in the workspace reads and adds them; members delete only their own. */
export function NotesSection({ formId, s }: { formId: string; s: SubmissionDetail }) {
  const access = useInboxAccess();
  const refresh = useRefresh(formId, s.id);
  const [body, setBody] = useState("");
  const add = useMutation({
    mutationFn: (text: string) => api.submissions.addNote(formId, s.id, text),
    onSuccess: () => setBody(""),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (noteId: string) => api.submissions.removeNote(formId, s.id, noteId),
    onSuccess: () => toast.success("Note deleted"),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: refresh,
  });
  if (!access.notes) return null;
  const tooLong = body.length > NOTE_MAX;
  return (
    <div>
      <h3 className={H3}>Notes</h3>
      {s.notes.length > 0 && (
        <ul className="mb-3 space-y-2">
          {s.notes.map((n) => (
            <li key={n.id} className="group/note relative rounded-[8px] bg-white/[0.02] px-3 py-2 pr-10 shadow-card">
              <p className="text-[12px] text-fog">
                <span className="font-[510] text-mist">{n.authorName ?? "Former member"}</span>{" "}
                <time dateTime={new Date(n.createdAt).toISOString()} title={fmtDate(n.createdAt)}>
                  {fmtRelative(n.createdAt)}
                </time>
              </p>
              <p dir="auto" className="mt-0.5 text-sm break-words whitespace-pre-wrap text-paper">
                {n.body}
              </p>
              {n.canDelete && (
                <Button
                  variant="ghost"
                  size="iconXs"
                  className="absolute top-1.5 right-1.5 opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover/note:opacity-100 pointer-fine:focus-visible:opacity-100"
                  aria-label="Delete note"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(n.id)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim() && !tooLong) add.mutate(body);
        }}
      >
        <label htmlFor="note-body" className="sr-only">
          Add a note
        </label>
        <Textarea
          id="note-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim() && !tooLong) {
              e.preventDefault();
              add.mutate(body);
            }
          }}
          placeholder="Add a note for your team"
          className="min-h-16"
          aria-invalid={tooLong || undefined}
          aria-describedby="note-hint"
        />
        <div className="mt-1.5 flex items-center gap-2">
          <p id="note-hint" className={cn("mr-auto text-[12px] text-fog tabular-nums", tooLong && "text-soft-red")}>
            {tooLong ? `${body.length - NOTE_MAX} characters too long` : "Only people in this workspace see notes."}
          </p>
          <Button type="submit" size="xs" variant="secondary" disabled={!body.trim() || tooLong || add.isPending}>
            {add.isPending ? "Adding…" : "Add note"}
          </Button>
        </div>
      </form>
    </div>
  );
}

/**
 * Edit the field values (owners and admins). Only values change; the server keeps the /submit size limits,
 * records the edit time and adds a note naming the changed fields.
 */
export function EditFieldsForm({ formId, s, onDone }: { formId: string; s: SubmissionDetail; onDone: () => void }) {
  const refresh = useRefresh(formId, s.id);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(s.fields));
  const save = useMutation({
    mutationFn: () => {
      const changed = Object.fromEntries(s.fields.filter(([k, v]) => values[k] !== v).map(([k]) => [k, values[k] ?? ""]));
      return api.submissions.update(formId, s.id, { fields: changed });
    },
    onSuccess: (r) => {
      toast.success(r.changedFields.length ? "Submission updated" : "Nothing changed");
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: refresh,
  });
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onDone();
        }
      }}
    >
      {s.fields.map(([k], i) => {
        const v = values[k] ?? "";
        const long = v.length > 80 || v.includes("\n");
        const id = `edit-field-${i}`;
        return (
          <div key={`${k}-${i}`}>
            <label htmlFor={id} className="mb-1 block text-[12.5px] break-words text-fog">
              {k}
            </label>
            {long ? (
              <Textarea id={id} dir="auto" maxLength={10_000} value={v} onChange={(e) => setValues((p) => ({ ...p, [k]: e.target.value }))} autoFocus={i === 0} />
            ) : (
              <Input id={id} dir="auto" maxLength={10_000} value={v} onChange={(e) => setValues((p) => ({ ...p, [k]: e.target.value }))} autoFocus={i === 0} />
            )}
          </div>
        );
      })}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save changes"}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onDone} disabled={save.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
