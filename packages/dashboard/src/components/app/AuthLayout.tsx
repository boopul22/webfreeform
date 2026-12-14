import type { ReactNode } from "react";
import { Card, CardContent } from "../ui/card";
import { Logo } from "./Logo";

export function AuthLayout({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-void px-4 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="mb-8">
        <Logo to="/login" />
      </div>
      <Card className="w-full max-w-[420px] bg-carbon">
        <CardContent className="p-6 sm:p-8">{children}</CardContent>
      </Card>
      {footer && <div className="mt-6 text-center text-sm text-fog">{footer}</div>}
    </div>
  );
}
