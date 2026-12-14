import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { useParams } from "react-router";
import { AuthLayout } from "../components/app/AuthLayout";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { api, errorMessage } from "../lib/api";

/** /r/:token: someone was asked to receive an account's form submissions. Viewing never confirms; the button does. */
export default function RecipientConfirm() {
  const { token = "" } = useParams();
  const info = useQuery({ queryKey: ["recipient-token", token], queryFn: () => api.auth.recipientPeek(token), retry: false, staleTime: Infinity });
  const confirm = useMutation({ mutationFn: () => api.auth.recipientConfirm(token) });
  const t = info.data?.token;

  if (confirm.isSuccess || t?.state === "confirmed") {
    return (
      <AuthLayout>
        <div className="flex flex-col items-center text-center">
          <CheckCircle2 className="mb-3 size-10 text-soft-lime" aria-hidden="true" />
          <h1 className="text-xl font-[590] tracking-[-0.012em] text-paper">Address confirmed</h1>
          <p className="mt-2 text-sm text-fog" role="status">
            <strong className="break-all text-paper">{confirm.data?.email ?? t?.email}</strong> will now receive submissions from the forms it is added to.
            Every notification has a link to stop them.
          </p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      {info.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : !t || info.isError ? (
        <>
          <h1 className="text-xl font-[590] tracking-[-0.012em] text-paper">This link is not valid</h1>
          <p className="mt-2 text-sm text-fog">Ask the account owner to send a new confirmation email.</p>
        </>
      ) : t.state !== "valid" ? (
        <>
          <h1 className="text-xl font-[590] tracking-[-0.012em] text-paper">{t.state === "expired" ? "This link has expired" : "This link was already used"}</h1>
          <p className="mt-2 text-sm text-fog">Confirmation links last 24 hours. Ask the account owner to send a new one.</p>
        </>
      ) : (
        <>
          <h1 className="text-xl font-[590] tracking-[-0.012em] text-paper">Receive form submissions?</h1>
          <p className="mt-2 text-sm text-fog">
            The account <strong className="break-all text-paper">{t.ownerEmail}</strong> wants to send its website form submissions to{" "}
            <strong className="break-all text-paper">{t.email}</strong>.
          </p>
          <p className="mt-2 text-sm text-fog">Confirm only if you know this account. If you don&apos;t, close this page and nothing will be sent.</p>
          {confirm.isError && (
            <p role="alert" className="mt-4 rounded-[8px] bg-soft-red/[0.08] p-3 text-sm text-soft-red">
              {errorMessage(confirm.error)}
            </p>
          )}
          <Button className="mt-6 w-full" size="lg" onClick={() => confirm.mutate()} disabled={confirm.isPending}>
            {confirm.isPending ? "Confirming…" : "Yes, send them to me"}
          </Button>
        </>
      )}
    </AuthLayout>
  );
}
