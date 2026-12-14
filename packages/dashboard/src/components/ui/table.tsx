import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const Table = ({ className, ...p }: ComponentProps<"table">) => (
  <div className="w-full overflow-x-auto overscroll-x-contain">
    <table data-slot="table" className={cn("w-full caption-bottom text-sm/5", className)} {...p} />
  </div>
);
export const TableHeader = ({ className, ...p }: ComponentProps<"thead">) => (
  <thead className={cn("[&_tr]:border-b [&_tr]:border-white/[0.06]", className)} {...p} />
);
export const TableBody = ({ className, ...p }: ComponentProps<"tbody">) => <tbody className={cn("[&_tr:last-child]:border-0", className)} {...p} />;
export const TableRow = ({ className, ...p }: ComponentProps<"tr">) => (
  <tr
    className={cn(
      "border-b border-white/[0.06] transition-colors duration-150 ease-[ease] hover:bg-white/[0.02] data-[state=selected]:bg-white/[0.04]",
      className,
    )}
    {...p}
  />
);
export const TableHead = ({ className, ...p }: ComponentProps<"th">) => (
  <th className={cn("h-9 px-3 text-left align-middle text-[12.5px] font-[510] whitespace-nowrap text-fog", className)} {...p} />
);
export const TableCell = ({ className, ...p }: ComponentProps<"td">) => <td className={cn("px-3 py-2.5 align-middle text-mist", className)} {...p} />;
