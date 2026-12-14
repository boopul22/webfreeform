import { DropdownMenu as DM } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const DropdownMenu = DM.Root;
export const DropdownMenuTrigger = DM.Trigger;

export const DropdownMenuContent = ({ className, sideOffset = 4, collisionPadding = 8, ...p }: ComponentProps<typeof DM.Content>) => (
  <DM.Portal>
    <DM.Content
      data-slot="dropdown-menu-content"
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn("z-50 max-h-[min(70dvh,var(--radix-dropdown-menu-content-available-height))] min-w-48 overscroll-contain overflow-y-auto rounded-[12px] border border-white/[0.08] bg-obsidian p-1 shadow-[0_8px_24px_rgb(0_0_0/0.5)]", className)}
      {...p}
    />
  </DM.Portal>
);

export const DropdownMenuItem = ({ className, variant, ...p }: ComponentProps<typeof DM.Item> & { variant?: "danger" }) => (
  <DM.Item
    data-slot="dropdown-menu-item"
    className={cn(
      "flex min-h-8 cursor-default items-center gap-2 rounded-[8px] px-2.5 py-1 text-sm text-mist outline-none select-none max-sm:min-h-11 [&_svg]:size-4 [&_svg]:text-fog",
      "data-[disabled]:pointer-events-none data-[disabled]:opacity-45 data-[highlighted]:bg-white/[0.06] data-[highlighted]:text-paper",
      variant === "danger" && "text-soft-red data-[highlighted]:bg-soft-red/[0.08] data-[highlighted]:text-soft-red [&_svg]:text-soft-red",
      className,
    )}
    {...p}
  />
);

export const DropdownMenuCheckboxItem = ({ className, children, ...p }: ComponentProps<typeof DM.CheckboxItem>) => (
  <DM.CheckboxItem
    className={cn(
      "relative flex min-h-8 cursor-default items-center gap-2 rounded-[8px] py-1 pr-2.5 pl-8 text-sm text-mist outline-none select-none max-sm:min-h-11",
      "data-[disabled]:pointer-events-none data-[disabled]:opacity-45 data-[highlighted]:bg-white/[0.06] data-[highlighted]:text-paper",
      className,
    )}
    {...p}
  >
    <span className="absolute left-2 flex size-4 items-center justify-center rounded-[4px] border border-smoke data-[state=checked]:border-transparent">
      <DM.ItemIndicator className="flex size-4 items-center justify-center rounded-[4px] bg-soft-lime text-void">
        <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
          <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </DM.ItemIndicator>
    </span>
    {children}
  </DM.CheckboxItem>
);

export const DropdownMenuLabel = ({ className, ...p }: ComponentProps<typeof DM.Label>) => (
  <DM.Label className={cn("px-2.5 py-1.5 text-[12.5px] text-fog", className)} {...p} />
);
export const DropdownMenuSeparator = ({ className, ...p }: ComponentProps<typeof DM.Separator>) => (
  <DM.Separator className={cn("my-1 h-px bg-graphite", className)} {...p} />
);

/** Right-aligned keyboard hint, e.g. "G then S". */
export const DropdownMenuShortcut = ({ className, ...p }: ComponentProps<"span">) => (
  <span className={cn("ml-auto pl-4 text-xs tracking-wide text-ash pointer-coarse:hidden", className)} {...p} />
);
