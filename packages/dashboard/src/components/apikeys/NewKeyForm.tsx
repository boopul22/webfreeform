import { useMutation } from "@tanstack/react-query";
import { useState, type KeyboardEvent } from "react";
import { SwapLabel } from "../ui/badge";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Field } from "../ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { api, errorMessage, type ApiKeyCreated, type ApiScope, type FormSummary } from "../../lib/api";
import { cn } from "../../lib/utils";
import { SCOPE_HELP, SCOPE_LABEL } from "./labels";

const EXPIRY = [
  { value: "never", label: "Never", days: null },
  { value: "30", label: "In 30 days", days: 30 },
  { value: "90", label: "In 90 days", days: 90 },
  { value: "365", label: "In 1 year", days: 365 },
] as const;

const SCOPE_ORDER: ApiScope[] = ["submissions:read", "forms:read", "forms:write", "submissions:write"];

const ROW = "flex min-h-11 items-start gap-3 rounded-[6px] px-3 py-2.5 sm:min-h-10";

/**
 * Inline "New API key" form. Read submissions is always on (the server requires it). Permissions and forms are
 * fixed once the key exists, so the form says so before it is created.
 */
export function NewKeyForm({
  forms,
  allowedScopes,
  onCreated,
  onCancel,
}: {
  forms: FormSummary[];
  allowedScopes: readonly ApiScope[];
  onCreated: (created: ApiKeyCreated) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>(["submissions:read"]);
  const [allForms, setAllForms] = useState(true);
  const [formIds, setFormIds] = useState<string[]>([]);
  const [expiry, setExpiry] = useState<string>("never");

  const create = useMutation({
    mutationFn: () =>
      api.apiKeys.create({
        name: name.trim(),
        scopes,
        formIds: allForms ? null : formIds,
        expiresInDays: EXPIRY.find((e) => e.value === expiry)?.days ?? null,
      }),
    onSuccess: (res) => onCreated({ apiKey: res.apiKey, key: res.key }),
  });

  const err = create.error ? errorMessage(create.error) : null;
  const field = (create.error as { field?: string } | null)?.field;
  const noForms = !allForms && formIds.length === 0;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && !create.isPending) {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <form
      aria-labelledby="new-key-title"
      className="wff-float-in space-y-5 rounded-[8px] p-4 shadow-card"
      onKeyDown={onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        if (!noForms) create.mutate();
      }}
    >
      <div>
        <h3 id="new-key-title" className="text-sm/5 font-[590] text-paper">
          New API key
        </h3>
        <p className="mt-1 text-[13px]/5 text-fog">You can&apos;t change permissions or forms after the key is created.</p>
      </div>

      <Field id="key-name" label="Name" hint='So you can tell your keys apart, for example "CRM sync".' error={field === "name" ? err : null}>
        <Input
          id="key-name"
          required
          autoFocus
          maxLength={60}
          autoComplete="off"
          enterKeyHint="done"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={field === "name" || undefined}
          aria-describedby={field === "name" ? "key-name-error" : "key-name-hint"}
        />
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-sm font-[510] text-mist">Permissions</legend>
        <ul className="-mx-3 space-y-0.5">
          {SCOPE_ORDER.filter((s) => allowedScopes.includes(s)).map((s) => {
            const always = s === "submissions:read";
            const id = `key-scope-${s.replace(":", "-")}`;
            return (
              <li key={s}>
                <label htmlFor={id} className={cn(ROW, always ? "cursor-default" : "cursor-pointer hover:bg-white/[0.03] active:bg-white/[0.05]", "transition-colors duration-150 ease-[ease]")}>
                  <Checkbox
                    id={id}
                    className="mt-0.5 shrink-0"
                    checked={scopes.includes(s)}
                    disabled={always}
                    aria-describedby={`${id}-desc`}
                    onChange={(e) => setScopes((cur) => (e.target.checked ? [...cur, s] : cur.filter((x) => x !== s)))}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm/5 font-[510] text-mist">
                      {SCOPE_LABEL[s]}
                      {always && <span className="font-normal text-fog"> (always on)</span>}
                    </span>
                    <span id={`${id}-desc`} className="block text-[13px]/5 text-fog">
                      {SCOPE_HELP[s]}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        {field === "scopes" && err && (
          <p role="alert" className="mt-2 text-[12.5px] leading-4 font-[510] text-soft-red">
            {err}
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-[510] text-mist">Forms</legend>
        <div className="-mx-3 space-y-0.5">
          {[
            { all: true, label: "All forms", help: "Includes forms you create later." },
            { all: false, label: "Only the forms I pick", help: "The key can't see any other form." },
          ].map((o) => (
            <label
              key={String(o.all)}
              htmlFor={`key-forms-${o.all ? "all" : "some"}`}
              className={cn(ROW, "cursor-pointer transition-colors duration-150 ease-[ease] hover:bg-white/[0.03] active:bg-white/[0.05]")}
            >
              <input
                id={`key-forms-${o.all ? "all" : "some"}`}
                type="radio"
                name="key-forms"
                className="mt-0.5 size-4 shrink-0 accent-soft-lime"
                checked={allForms === o.all}
                onChange={() => setAllForms(o.all)}
              />
              <span className="min-w-0">
                <span className="block text-sm/5 font-[510] text-mist">{o.label}</span>
                <span className="block text-[13px]/5 text-fog">{o.help}</span>
              </span>
            </label>
          ))}
        </div>
        {!allForms && (
          <div className="mt-2 border-l border-white/[0.08] pl-3 sm:ml-7">
            {forms.length === 0 ? (
              <p className="py-2 text-[13px]/5 text-fog">You don&apos;t have any forms yet.</p>
            ) : (
              <ul aria-label="Forms this key can use" className="max-h-64 space-y-0.5 overflow-y-auto">
                {forms.map((f) => {
                  const id = `key-form-${f.id}`;
                  return (
                    <li key={f.id}>
                      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[6px] px-2 text-sm/5 text-mist transition-colors duration-150 ease-[ease] hover:bg-white/[0.03] sm:min-h-9">
                        <Checkbox
                          id={id}
                          className="shrink-0"
                          checked={formIds.includes(f.id)}
                          onChange={(e) => setFormIds((cur) => (e.target.checked ? [...cur, f.id] : cur.filter((x) => x !== f.id)))}
                        />
                        <span className="min-w-0 truncate" dir="auto" title={f.name}>
                          {f.name}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {(noForms || field === "formIds") && (
              <p role={field === "formIds" ? "alert" : undefined} className={cn("mt-1.5 text-[12.5px] leading-4", field === "formIds" ? "font-[510] text-soft-red" : "text-fog")}>
                {field === "formIds" && err ? err : "Pick at least one form."}
              </p>
            )}
          </div>
        )}
      </fieldset>

      <Field id="key-expiry" label="Expires">
        <Select value={expiry} onValueChange={setExpiry}>
          <SelectTrigger id="key-expiry" className="w-full sm:w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EXPIRY.map((e) => (
              <SelectItem key={e.value} value={e.value}>
                {e.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {err && !field && (
        <p role="alert" className="text-[13px]/5 font-[510] text-soft-red">
          {err}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={create.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending || !name.trim() || noForms}>
          <SwapLabel labels={["Create key", "Creating…"]} active={create.isPending ? 1 : 0} />
        </Button>
      </div>
    </form>
  );
}
