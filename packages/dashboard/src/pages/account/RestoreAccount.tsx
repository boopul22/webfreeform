import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { AuthLayout } from "../../components/app/AuthLayout";
import { SwapLabel } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { api, errorMessage } from "../../lib/api";
import { authClient } from "../../lib/auth-client";

/**
 * Shown instead of the dashboard when the signed-in account is waiting for deletion (the API answers 410).
 * Signing in again was the re-authentication; one click restores the account.
 */
export default function RestoreAccount({ message }: { message: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const restore = useMutation({
    mutationFn: () => api.account.restore(),
    onSuccess: () => qc.resetQueries(),
  });
  const signOut = useMutation({
    mutationFn: async () => {
      await authClient.signOut();
    },
    onSettled: () => {
      qc.clear();
      navigate("/login", { replace: true });
    },
  });
  return (
    <AuthLayout>
      <h1 className="text-xl font-[590] tracking-[-0.012em] text-paper">Restore your account?</h1>
      <p className="mt-2 text-sm text-fog">{message}</p>
      <p className="mt-2 text-sm text-fog">
        Until then your forms don&apos;t accept submissions. Restore the account to turn them back on and keep your data.
      </p>
      {restore.isError && (
        <p role="alert" className="mt-4 rounded-[8px] bg-soft-red/[0.08] p-3 text-sm text-soft-red">
          {errorMessage(restore.error)}
        </p>
      )}
      <Button className="mt-6 w-full" size="lg" onClick={() => restore.mutate()} disabled={restore.isPending || signOut.isPending}>
        <SwapLabel labels={["Restore my account", "Restoring…"]} active={restore.isPending ? 1 : 0} />
      </Button>
      <Button className="mt-2 w-full" variant="ghost" onClick={() => signOut.mutate()} disabled={restore.isPending || signOut.isPending}>
        Keep it deleted and sign out
      </Button>
    </AuthLayout>
  );
}
