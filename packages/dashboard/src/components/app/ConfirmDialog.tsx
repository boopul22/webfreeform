import { useState, type ReactNode } from "react";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";

/**
 * A destructive action behind a confirmation dialog. Uncontrolled with a `trigger`, or controlled with
 * `open`/`onOpenChange` (e.g. opened from a dropdown item or a sheet, where a trigger can't live).
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  onConfirm,
  pending,
  children,
  confirmDisabled,
  open: openProp,
  onOpenChange,
}: {
  trigger?: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<unknown> | void;
  pending?: boolean;
  children?: ReactNode;
  confirmDisabled?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (o: boolean) => {
    if (openProp === undefined) setOpenState(o);
    onOpenChange?.(o);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending || confirmDisabled}
            onClick={async () => {
              try {
                await onConfirm();
                setOpen(false);
              } catch {
                /* the caller shows a toast; keep the dialog open */
              }
            }}
          >
            {/* Both labels share one cell so the button keeps its width while working (shift audit P1-8). */}
            <span className="grid">
              <span className={cn("col-start-1 row-start-1", pending && "invisible")}>{confirmLabel}</span>
              <span className={cn("col-start-1 row-start-1", !pending && "invisible")}>Working…</span>
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
