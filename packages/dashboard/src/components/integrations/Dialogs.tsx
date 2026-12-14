import { useMutation } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { ApiError, errorMessage } from "../../lib/api";
import { CopyButton } from "../app/CopyButton";
import { SwapLabel } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Field } from "../ui/label";

const NO_AUTOFIX = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const;

/** A dialog with a few text fields and one submit button. Errors from the API show under the matching field. */
export function FieldsDialog({
  open,
  onOpenChange,
  title,
  description,
  fields,
  submitLabel,
  pendingLabel,
  onSubmit,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  fields: { key: string; label: string; hint?: ReactNode; placeholder?: string; initial?: string; required?: boolean; type?: "url" | "text"; inputMode?: "numeric" | "text"; maxLength?: number }[];
  submitLabel: string;
  pendingLabel: string;
  onSubmit: (values: Record<string, string>) => Promise<unknown>;
  children?: ReactNode;
}) {
  const id = useId();
  const initial = () => Object.fromEntries(fields.map((f) => [f.key, f.initial ?? ""]));
  const [values, setValues] = useState<Record<string, string>>(initial);
  // Reset whenever the dialog opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => (open ? setValues(initial()) : undefined), [open]);
  const save = useMutation({ mutationFn: () => onSubmit(values) });
  useEffect(() => (open ? save.reset() : undefined), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const err = save.error;
  const fieldError = (key: string) => (err instanceof ApiError && err.field === key ? err.message : null);
  const general = err && !(err instanceof ApiError && fields.some((f) => f.key === err.field)) ? errorMessage(err) : null;
  const missing = fields.some((f) => f.required && !values[f.key]?.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!missing) save.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {fields.map((f, i) => {
            const fid = `${id}-${f.key}`;
            const e = fieldError(f.key);
            return (
              <Field key={f.key} id={fid} label={f.label} hint={f.hint} error={e}>
                <Input
                  id={fid}
                  type={f.type === "url" ? "url" : "text"}
                  inputMode={f.inputMode}
                  value={values[f.key] ?? ""}
                  placeholder={f.placeholder}
                  maxLength={f.maxLength ?? 2048}
                  required={f.required}
                  autoFocus={i === 0}
                  aria-invalid={e ? true : undefined}
                  aria-describedby={e ? `${fid}-error` : f.hint ? `${fid}-hint` : undefined}
                  onChange={(ev) => setValues((v) => ({ ...v, [f.key]: ev.target.value }))}
                  {...NO_AUTOFIX}
                />
              </Field>
            );
          })}
          {children}
          {general && (
            <p role="alert" className="flex items-start gap-2 text-[13px]/5 text-soft-red">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {general}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || missing}>
              <SwapLabel labels={[submitLabel, pendingLabel]} active={save.isPending ? 1 : 0} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Shows a webhook signing secret once (after create or rotate). */
export function SecretDialog({ secret, onClose }: { secret: string | null; onClose: () => void }) {
  const id = useId();
  return (
    <Dialog open={!!secret} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Copy your signing secret</DialogTitle>
          <DialogDescription>
            Use it to check the X-WebfreeForm-Signature header on each request. This is the only time we show it.
          </DialogDescription>
        </DialogHeader>
        <Field id={id} label="Signing secret">
          <div className="flex gap-2">
            <Input id={id} readOnly value={secret ?? ""} className="font-mono text-[13px]" onFocus={(e) => e.currentTarget.select()} />
            <CopyButton value={secret ?? ""} size="default" />
          </div>
        </Field>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
