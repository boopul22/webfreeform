import { Tooltip as TP } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";

export const TooltipProvider = TP.Provider;

export function Tooltip({ content, children, side, ...p }: { content: ReactNode; children: ReactNode; side?: "top" | "right" | "bottom" | "left" } & ComponentProps<typeof TP.Root>) {
  return (
    <TP.Root delayDuration={200} {...p}>
      <TP.Trigger asChild>{children}</TP.Trigger>
      <TP.Portal>
        <TP.Content side={side} sideOffset={6} collisionPadding={8} className="z-50 rounded-[6px] bg-obsidian px-2 py-1 text-[12.5px] text-mist shadow-pop">
          {content}
        </TP.Content>
      </TP.Portal>
    </TP.Root>
  );
}
