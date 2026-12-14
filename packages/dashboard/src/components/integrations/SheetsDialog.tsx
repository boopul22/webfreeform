import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, ExternalLink, FilePlus2, FolderOpen, Send, TriangleAlert } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { ApiError, api, errorMessage, type IntegrationSummary, type SheetsFormatInput } from "../../lib/api";
import { qk } from "../../lib/queries";
import { cn } from "../../lib/utils";
import { SwapLabel } from "../ui/badge";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Field } from "../ui/label";
import { pickSpreadsheet } from "./googlePicker";

/**
 * What a Sheets dialog is doing: choosing where rows go (right after Google, or from the menu), the "connected"
 * screen with a test button, or changing the row format.
 */
export type SheetsDialogState =
  | { kind: "choose"; integrationId: string; current?: IntegrationSummary }
  | { kind: "done"; i: IntegrationSummary }
  | { kind: "format"; i: IntegrationSummary }
  | null;

const ROW = "flex min-h-11 items-start gap-3 rounded-[6px] px-3 py-2.5 sm:min-h-10";
const DEFAULT_FORMAT: SheetsFormatInput = { layout: "columns", timestamp: true, submissionId: false, formName: false };

/** Format from a connection's display data (layout + comma list of extra columns), or the defaults. */
export function formatFromDisplay(d: Record<string, string> | undefined): SheetsFormatInput {
  if (!d?.layout) return DEFAULT_FORMAT;
  const extras = (d.extras ?? "").split(",");
  return { layout: d.layout === "summary" ? "summary" : "columns", timestamp: extras.includes("timestamp"), submissionId: extras.includes("submissionId"), formName: extras.includes("formName") };
}

export function formatLabel(d: Record<string, string>): string | null {
  if (!d.layout) return null;
  return d.layout === "summary" ? "All fields in one cell" : "One column per field";
}

/** Row layout and extra columns. Shared by the choose and format dialogs. */
function FormatFields({ value, onChange }: { value: SheetsFormatInput; onChange: (v: SheetsFormatInput) => void }) {
  const id = useId();
  const layouts: { v: SheetsFormatInput["layout"]; label: string; help: string }[] = [
    { v: "columns", label: "One column per field (recommended)", help: "A bold header row with each field name, then one row per submission. Easy to sort, filter and chart." },
    { v: "summary", label: "All fields in one cell", help: "Each submission as “Name: value” lines in a single column. Handy when your form changes often." },
  ];
  const extras: { k: "timestamp" | "submissionId" | "formName"; label: string }[] = [
    { k: "timestamp", label: "Timestamp (UTC)" },
    { k: "submissionId", label: "Submission ID" },
    { k: "formName", label: "Form name" },
  ];
  return (
    <div className="grid gap-4">
      <fieldset>
        <legend className="mb-1.5 text-sm font-[510] text-mist">Row format</legend>
        <div className="space-y-0.5">
          {layouts.map((o) => (
            <label
              key={o.v}
              htmlFor={`${id}-${o.v}`}
              className={cn(ROW, "cursor-pointer transition-colors duration-150 ease-[ease] hover:bg-white/[0.03] active:bg-white/[0.05]")}
            >
              <input
                id={`${id}-${o.v}`}
                type="radio"
                name={`${id}-layout`}
                className="mt-0.5 size-4 shrink-0 accent-soft-lime"
                checked={value.layout === o.v}
                onChange={() => onChange({ ...value, layout: o.v })}
              />
              <span className="min-w-0">
                <span className="block text-sm/5 font-[510] text-mist">{o.label}</span>
                <span className="block text-[13px]/5 text-fog">{o.help}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-sm font-[510] text-mist">Extra columns</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1 px-3">
          {extras.map((x) => (
            <label key={x.k} htmlFor={`${id}-${x.k}`} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm/5 text-mist sm:min-h-9">
              <Checkbox id={`${id}-${x.k}`} checked={value[x.k]} onChange={(e) => onChange({ ...value, [x.k]: e.target.checked })} />
              {x.label}
            </label>
          ))}
        </div>
        <p className="mt-1 px-3 text-[13px]/5 text-fog">Uploaded files always get a Files column with download links.</p>
      </fieldset>
    </div>
  );
}

function ErrorLine({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex items-start gap-2 text-[13px]/5 text-soft-red">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {errorMessage(error)}
    </p>
  );
}

/**
 * Google Sheets setup, kept to one choice. Connect goes straight to Google; back here, "choose" asks only where rows
 * go: a new spreadsheet we make (one click, name prefilled) or one the user already has (Google Drive picker; we
 * add a Submissions tab so their own tabs are untouched). Row format uses sensible defaults and lives in the menu.
 * "done" confirms it worked and offers a test row; "format" changes the row format of a working connection.
 */
export function SheetsDialog({
  formId,
  formName,
  state,
  onClose,
  onDone,
}: {
  formId: string;
  formName: string;
  state: SheetsDialogState;
  onClose: () => void;
  /** A spreadsheet is connected: show the "connected" screen. */
  onDone: (i: IntegrationSummary) => void;
}) {
  const qc = useQueryClient();
  const id = useId();
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<SheetsFormatInput>(DEFAULT_FORMAT);
  const refresh = () => void qc.invalidateQueries({ queryKey: qk.integrations(formId) });

  const connected = (i: IntegrationSummary) => {
    refresh();
    onDone(i);
  };

  const create = useMutation({
    mutationFn: (integrationId: string) => api.integrations.googleCreateSheet(formId, integrationId, { title: title.trim() }),
    onSuccess: (r) => connected(r.integration),
  });
  const pick = useMutation({
    mutationFn: async (integrationId: string) => {
      const cfg = await api.integrations.googlePicker(formId, integrationId);
      const doc = await pickSpreadsheet(cfg);
      if (!doc) return null;
      return api.integrations.googleUseSheet(formId, integrationId, { spreadsheetId: doc.id });
    },
    onSuccess: (r) => r && connected(r.integration),
  });
  const test = useMutation({
    mutationFn: (i: IntegrationSummary) => api.integrations.test(formId, i.id),
    onSuccess: () => refresh(),
  });
  const save = useMutation({
    mutationFn: (i: IntegrationSummary) => api.integrations.update(formId, i.id, { format }),
    onSuccess: () => {
      refresh();
      toast.success("Row format saved");
      onClose();
    },
  });

  const key = state ? `${state.kind}:${state.kind === "choose" ? state.integrationId : state.i.id}` : "";
  useEffect(() => {
    if (!state) return;
    setTitle(`${formName || "Form"} submissions`.slice(0, 100));
    setFormat(state.kind === "format" ? formatFromDisplay(state.i.display) : DEFAULT_FORMAT);
    create.reset();
    pick.reset();
    test.reset();
    save.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const busy = create.isPending || pick.isPending || save.isPending;
  const titleError = create.error instanceof ApiError && create.error.field === "title" ? create.error.message : null;
  const tested = test.data?.delivery;

  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        {state?.kind === "choose" && (
          <>
            <DialogHeader>
              <DialogTitle>{state.current ? "Change spreadsheet" : "Where should submissions go?"}</DialogTitle>
              <DialogDescription>Each new submission becomes a row. You can change this later.</DialogDescription>
            </DialogHeader>

            <form
              className="grid gap-3 rounded-[8px] border border-soft-lime/25 bg-soft-lime/[0.04] p-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (title.trim()) create.mutate(state.integrationId);
              }}
            >
              <div className="flex items-start gap-3">
                <FilePlus2 className="mt-0.5 size-5 shrink-0 text-soft-lime" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm/5 font-[590] text-paper">
                    Create a new spreadsheet <span className="ml-1 font-[510] text-soft-lime">Recommended</span>
                  </p>
                  <p className="text-[13px]/5 text-fog">We make it in your Google Drive with the columns ready. Nothing to set up.</p>
                </div>
              </div>
              <Field id={`${id}-title`} label="Name" error={titleError}>
                <Input
                  id={`${id}-title`}
                  value={title}
                  maxLength={100}
                  required
                  aria-invalid={titleError ? true : undefined}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <ErrorLine error={create.error && !titleError ? create.error : null} />
              <Button type="submit" disabled={busy || !title.trim()} className="w-full">
                <SwapLabel labels={["Create spreadsheet", "Creating…"]} active={create.isPending ? 1 : 0} />
              </Button>
            </form>

            <div className="flex items-center gap-3 text-[12px] text-ash" aria-hidden="true">
              <span className="h-px flex-1 bg-white/[0.08]" />
              or
              <span className="h-px flex-1 bg-white/[0.08]" />
            </div>

            <div className="grid gap-2">
              <Button type="button" variant="secondary" onClick={() => pick.mutate(state.integrationId)} disabled={busy} className="w-full">
                <FolderOpen aria-hidden="true" />
                <SwapLabel labels={["Use a spreadsheet I already have", "Opening Google Drive…"]} active={pick.isPending ? 1 : 0} />
              </Button>
              <p className="text-center text-[13px]/5 text-fog">We add a tab called Submissions to it. Your other tabs are not touched.</p>
              <ErrorLine error={pick.error} />
            </div>
          </>
        )}

        {state?.kind === "done" && (
          <>
            <DialogHeader>
              <CircleCheck className="mb-1 size-8 text-soft-lime" aria-hidden="true" />
              <DialogTitle>Google Sheets is connected</DialogTitle>
              <DialogDescription>
                New submissions go to <span className="font-[510] text-mist">{state.i.display.spreadsheet ?? "your spreadsheet"}</span>
                {state.i.display.sheet ? (
                  <>
                    , tab <span className="font-[510] text-mist">{state.i.display.sheet}</span>
                  </>
                ) : null}
                . One row each, with a column per field.
              </DialogDescription>
            </DialogHeader>
            {tested?.status === "sent" && (
              <p role="status" className="flex items-start gap-2 text-[13px]/5 text-soft-lime">
                <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                Test row added. Open the spreadsheet to see it.
              </p>
            )}
            {tested && tested.status !== "sent" && <ErrorLine error={new Error(tested.error ? `Test failed: ${tested.error}` : "Test failed")} />}
            <ErrorLine error={test.error} />
            <DialogFooter>
              {state.i.display.link && (
                <Button asChild variant="secondary">
                  <a href={state.i.display.link} target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden="true" />
                    Open spreadsheet
                  </a>
                </Button>
              )}
              {tested?.status === "sent" ? (
                <Button type="button" onClick={onClose}>
                  Done
                </Button>
              ) : (
                <Button type="button" onClick={() => test.mutate(state.i)} disabled={test.isPending}>
                  <Send aria-hidden="true" />
                  <SwapLabel labels={["Send a test row", "Sending…"]} active={test.isPending ? 1 : 0} />
                </Button>
              )}
            </DialogFooter>
          </>
        )}

        {state?.kind === "format" && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(state.i);
            }}
          >
            <DialogHeader>
              <DialogTitle>Row format</DialogTitle>
              <DialogDescription>Applies to new rows. Rows and columns already in the sheet stay as they are; new columns go at the end.</DialogDescription>
            </DialogHeader>
            <FormatFields value={format} onChange={setFormat} />
            <ErrorLine error={save.error} />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                <SwapLabel labels={["Save", "Saving…"]} active={save.isPending ? 1 : 0} />
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
