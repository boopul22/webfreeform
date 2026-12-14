import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AuthLayout } from "../components/app/AuthLayout";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { api, errorMessage } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { safeNext } from "../lib/utils";


/**
 * Opening the link never signs anyone in (mail scanners prefetch links). The page shows which account the link
 * is for, and the person clicks Continue, which calls Better Auth's verify endpoint from this page.
 * The token is removed from the address bar straight away so it doesn't stay in history.
 */
export default function AuthCallback() {
  const [params] = useSearchParams();
  const [token] = useState(() => params.get("token") ?? "");
  const [next] = useState(() => safeNext(params.get("next")));
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (window.location.search.includes("token=")) window.history.replaceState(window.history.state, "", "/auth/callback");
  }, []);

  const info = useQuery({ queryKey: ["login-token", token], queryFn: () => api.auth.peek(token), enabled: !!token, retry: false, staleTime: Infinity });
  const confirm = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.magicLink.verify({ query: { token } });
      if (error) throw new Error(error.message ?? "This link has expired or was already used. Request a new one.");
    },
    onSuccess: async () => {
      await qc.invalidateQueries();
      navigate(next, { replace: true });
    },
  });

  const t = info.data?.token;
  return (
    <AuthLayout>
      {!token || (info.isSuccess && !t) ? (
        <Problem title="This link can't be used" text="Sign-in links work once and expire after 15 minutes. Request a new one." />
      ) : info.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : info.isError ? (
        <Problem title="Something went wrong" text={errorMessage(info.error)} />
      ) : t && t.state !== "valid" ? (
        <Problem title="This link has expired" text="Sign-in links expire after 15 minutes. Request a new one." />
      ) : t ? (
        <div>
          <h1 className="text-xl font-[590] tracking-[-0.012em] text-paper">{t.isSignup ? "Create your account" : "Confirm sign in"}</h1>
          <p className="mt-2 text-sm text-fog">
            {t.isSignup ? "You are creating an account for " : "You are signing in as "}
            <strong className="text-paper [overflow-wrap:anywhere]">{t.email}</strong>. Continue only if this is your email address.
          </p>
          {confirm.isError && (
            <p role="alert" className="mt-4 rounded-[8px] bg-soft-red/[0.08] p-3 text-sm text-soft-red">
              {errorMessage(confirm.error)}
            </p>
          )}
          <Button className="mt-6 w-full" size="lg" onClick={() => confirm.mutate()} disabled={confirm.isPending}>
            {confirm.isPending ? "Signing in…" : t.isSignup ? "Create account and continue" : "Continue to dashboard"}
          </Button>
        </div>
      ) : null}
    </AuthLayout>
  );
}

function Problem({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h1 className="text-xl font-[590] tracking-[-0.012em] text-paper">{title}</h1>
      <p className="mt-2 text-sm text-fog">{text}</p>
      <Button asChild className="mt-6 w-full">
        <Link to="/login">Get a new sign-in link</Link>
      </Button>
    </div>
  );
}
