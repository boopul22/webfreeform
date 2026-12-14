import { Select as SelectPrimitive } from "radix-ui";
import { Check, ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;

export const SelectTrigger = ({ className, children, ...p }: ComponentProps<typeof SelectPrimitive.Trigger>) => (
  <SelectPrimitive.Trigger
    data-slot="select-trigger"
    className={cn(
      "flex h-9 w-full items-center justify-between gap-2 rounded-[6px] border border-white/[0.08] bg-white/[0.02] px-3 text-left text-sm text-paper transition-colors duration-150 pointer-coarse:h-11",
      "hover:border-white/[0.14] focus:border-mist focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soft-lime/60 disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-ash",
      className,
    )}
    {...p}
  >
    {children}
    <SelectPrimitive.Icon asChild>
      <ChevronDown className="size-4 text-fog" aria-hidden="true" />
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
);

export const SelectContent = ({ className, children, position = "popper", collisionPadding = 8, ...p }: ComponentProps<typeof SelectPrimitive.Content>) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      data-slot="select-content"
      position={position}
      sideOffset={4}
      collisionPadding={collisionPadding}
      className={cn(
        "z-50 max-h-[min(18rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[12px] border border-white/[0.08] bg-obsidian p-1 shadow-[0_8px_24px_rgb(0_0_0/0.5)]",
        className,
      )}
      {...p}
    >
      <SelectPrimitive.Viewport className="overscroll-contain">{children}</SelectPrimitive.Viewport>
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
);

export const SelectItem = ({ className, children, ...p }: ComponentProps<typeof SelectPrimitive.Item>) => (
  <SelectPrimitive.Item
    data-slot="select-item"
    className={cn(
      "relative flex min-h-8 w-full cursor-default items-center gap-2 rounded-[8px] py-1 pr-8 pl-2.5 text-sm text-mist outline-none select-none pointer-coarse:min-h-11",
      "data-[disabled]:pointer-events-none data-[disabled]:text-ash data-[highlighted]:bg-white/[0.06] data-[highlighted]:text-paper",
      className,
    )}
    {...p}
  >
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    <SelectPrimitive.ItemIndicator className="absolute right-2.5">
      <Check className="size-4 text-soft-lime" aria-hidden="true" />
    </SelectPrimitive.ItemIndicator>
  </SelectPrimitive.Item>
);
