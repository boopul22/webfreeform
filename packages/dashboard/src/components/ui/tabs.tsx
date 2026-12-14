import { Tabs as TabsPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const Tabs = ({ className, ...p }: ComponentProps<typeof TabsPrimitive.Root>) => (
  <TabsPrimitive.Root data-slot="tabs" className={cn("flex flex-col gap-4", className)} {...p} />
);
export const TabsList = ({ className, ...p }: ComponentProps<typeof TabsPrimitive.List>) => (
  <TabsPrimitive.List
    data-slot="tabs-list"
    // p-0.5 + inset ring: the scroller would otherwise clip the focus ring (polish audit).
    className={cn("inline-flex w-fit max-w-full items-center gap-1.5 overflow-x-auto p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}
    {...p}
  />
);
export const TabsTrigger = ({ className, ...p }: ComponentProps<typeof TabsPrimitive.Trigger>) => (
  <TabsPrimitive.Trigger
    data-slot="tabs-trigger"
    className={cn(
      "inline-flex h-7 items-center gap-1.5 rounded-full border border-graphite px-3 text-[12.5px] font-[510] whitespace-nowrap text-fog transition-colors duration-150 pointer-coarse:h-10 pointer-coarse:px-3.5",
      "hover:border-smoke hover:text-paper active:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-soft-lime data-[state=active]:border-transparent data-[state=active]:bg-white/[0.08] data-[state=active]:text-paper [&_svg]:size-3.5",
      className,
    )}
    {...p}
  />
);
export const TabsContent = ({ className, ...p }: ComponentProps<typeof TabsPrimitive.Content>) => (
  <TabsPrimitive.Content data-slot="tabs-content" className={cn("outline-none", className)} {...p} />
);
