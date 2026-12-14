import { Switch as SwitchPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const Switch = ({ className, ...p }: ComponentProps<typeof SwitchPrimitive.Root>) => (
  <SwitchPrimitive.Root
    data-slot="switch"
    className={cn(
      "peer relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 ease-out",
      // Invisible 44px hit area on touch screens (keeps the visual size).
      "pointer-coarse:before:absolute pointer-coarse:before:-inset-3 pointer-coarse:before:content-['']",
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soft-lime disabled:cursor-not-allowed disabled:opacity-40",
      "data-[state=checked]:bg-mist data-[state=unchecked]:bg-graphite data-[state=unchecked]:shadow-[inset_0_0_0_1px_#383b3f]",
      className,
    )}
    {...p}
  >
    <SwitchPrimitive.Thumb className="pointer-events-none block size-4 translate-x-0.5 rounded-full transition-[translate,background-color] duration-150 ease-(--ease-out) data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-void data-[state=unchecked]:bg-fog" />
  </SwitchPrimitive.Root>
);
