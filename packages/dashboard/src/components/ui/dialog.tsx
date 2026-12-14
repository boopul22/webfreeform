import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export const DialogOverlay = ({ className, ...p }: ComponentProps<typeof DialogPrimitive.Overlay>) => (
  <DialogPrimitive.Overlay data-slot="dialog-overlay" className={cn("wff-overlay fixed inset-0 z-50 bg-black/60", className)} {...p} />
);

export function DialogContent({ className, children, ...p }: ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid grid-cols-[minmax(0,1fr)] max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto",
          "wff-dialog rounded-card border border-white/[0.06] bg-obsidian p-6 shadow-[0_8px_24px_rgb(0_0_0/0.5)] focus:outline-none",
          /* Phones: a bottom sheet (thumb reach, buttons never below the fold), clear of the home indicator. */
          "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0",
          "max-sm:max-h-[calc(100dvh-env(safe-area-inset-top)-1.5rem)] max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0",
          "max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
          className,
        )}
        {...p}
      >
        {children}
        {/* Centred on the 28px title line (p-6 = 24 + 14 - 16 = 22px); the glyph, not the hit box, meets the right edge. */}
        <DialogPrimitive.Close className="absolute top-[22px] right-4 flex size-8 items-center justify-center rounded-[6px] text-fog hover:bg-white/5 hover:text-paper focus-visible:outline-2 focus-visible:outline-soft-lime pointer-coarse:top-4 pointer-coarse:right-2.5 pointer-coarse:size-11">
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const DialogHeader = ({ className, ...p }: ComponentProps<"div">) => <div className={cn("flex flex-col gap-1 pr-8", className)} {...p} />;
export const DialogFooter = ({ className, ...p }: ComponentProps<"div">) => (
  <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...p} />
);
export const DialogTitle = ({ className, ...p }: ComponentProps<typeof DialogPrimitive.Title>) => (
  <DialogPrimitive.Title className={cn("text-[17px]/7 font-[590] tracking-[-0.012em] text-paper [overflow-wrap:anywhere]", className)} {...p} />
);
export const DialogDescription = ({ className, ...p }: ComponentProps<typeof DialogPrimitive.Description>) => (
  <DialogPrimitive.Description className={cn("text-sm/5 text-fog [overflow-wrap:anywhere]", className)} {...p} />
);
