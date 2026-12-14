import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { EdgeList, EdgeRow, RowIcon } from "../../components/app/List";
import { ComingSoon, SectionCard } from "../../components/app/Status";
import { ErrorCard, LoadingCard } from "../../components/app/States";
import { StatusText } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Field } from "../../components/ui/label";
import { api, errorMessage } from "../../lib/api";
import { cn } from "../../lib/utils";
import { useMe } from "../../lib/queries";

export default function Security() {
  const me = useMe();
  const config = useQuery({ queryKey: ["config"], queryFn: api.config, staleTime: Infinity });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [confirmEmail, setConfirmEmail] = useState("");
  const [confirming, setConfirming] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Opening the confirm moves focus into it; closing returns focus to the button that opened it.
  const opened = useRef(false);
  useEffect(() => {
    if (confirming) inputRef.current?.focus();
    else if (opened.current) triggerRef.current?.focus();
    opened.current = confirming;
  }, [confirming]);
  const del = useMutation({
    mutationFn: () => api.account.remove(confirmEmail),
    onSuccess: () => {
      qc.clear();
      toast.success("Your account is scheduled for deletion", { description: "Sign in within 30 days to restore it." });
      navigate("/login", { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (me.isLoading) return <LoadingCard />;
  if (me.isError || !me.data) return <ErrorCard error={me.error} retry={() => me.refetch()} />;
  const { user, providers } = me.data;
  const google = providers.includes("google");
  const matches = confirmEmail.trim().toLowerCase() === user.email.toLowerCase();
  const cancel = () => {
    setConfirming(false);
    setConfirmEmail("");
  };

  return (
    <>
      <SectionCard title="Sign-in methods" description="Ways you can sign in to this account.">
        <EdgeList label="Sign-in methods">
          <EdgeRow twoLine className="hover:bg-transparent active:bg-transparent">
            <RowIcon>
              <Mail />
            </RowIcon>
            <div className="min-w-0 flex-1">
              <p className="text-sm/5 font-[510] text-bone">Email link</p>
              <p className="truncate text-[13px]/5 text-fog" title={user.email}>
                A one-time link sent to <span dir="auto">{user.email}</span>
              </p>
            </div>
            <span className="icon-line">
              <StatusText>On</StatusText>
            </span>
          </EdgeRow>
          <EdgeRow twoLine className="hover:bg-transparent active:bg-transparent">
            <RowIcon>
              <svg viewBox="0 0 24 24" className="fill-current">
                <path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3zM12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22zM6.4 14a6 6 0 0 1 0-3.9V7.5H3.1a10 10 0 0 0 0 9zM12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5L6.4 10C7.2 7.7 9.4 6 12 6z" />
              </svg>
            </RowIcon>
            <div className="min-w-0 flex-1">
              <p className="text-sm/5 font-[510] text-bone">Google</p>
              <p className={cn("text-[13px]/5 text-fog", !google && "min-h-10 sm:min-h-5")}>
                {google
                  ? "Signs in with your Google account."
                  : config.data?.googleEnabled
                    ? "Choose Continue with Google on the sign-in page, with the same email."
                    : config.isLoading
                      ? ""
                      : "Google sign-in isn't set up on this server."}
              </p>
            </div>
            <span className="icon-line">
              <StatusText tone={google ? "ok" : "off"}>{google ? "Connected" : config.data?.googleEnabled || config.isLoading ? "Not connected" : "Not available"}</StatusText>
            </span>
          </EdgeRow>
        </EdgeList>
      </SectionCard>

      <SectionCard title="Sessions" badge={<ComingSoon />} description="See where you are signed in and sign out of other devices." />

      <SectionCard
        title="Delete account"
        danger
        description="Your forms stop accepting submissions at once and you are signed out everywhere. Your data is permanently removed after 30 days. Until then, signing in again lets you restore the account."
        footer={
          !confirming && (
            <Button ref={triggerRef} variant="outlineDanger" onClick={() => setConfirming(true)}>
              Delete my account
            </Button>
          )
        }
      >
        {confirming && (
          <form
            aria-labelledby="del-confirm-title"
            className="wff-float-in space-y-4 rounded-[8px] bg-soft-red/[0.06] p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
            onSubmit={(e) => {
              e.preventDefault();
              if (matches && !del.isPending) del.mutate();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !del.isPending) {
                e.preventDefault();
                cancel();
              }
            }}
          >
            <div>
              <h3 id="del-confirm-title" className="text-sm/5 font-[590] text-paper">
                Delete your account?
              </h3>
              <p className="mt-1 text-[13px]/5 text-fog">Type your account email to confirm. Changed your mind? Sign in again within 30 days to restore it.</p>
            </div>
            <Field id="del-confirm" label="Account email">
              <Input
                ref={inputRef}
                id="del-confirm"
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
                placeholder={user.email}
                type="email"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
              />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" onClick={cancel} disabled={del.isPending}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={!matches || del.isPending}>
                <span className="grid">
                  <span className={cn("col-start-1 row-start-1", del.isPending && "invisible")}>Delete account</span>
                  <span className={cn("col-start-1 row-start-1", !del.isPending && "invisible")}>Deleting…</span>
                </span>
              </Button>
            </div>
          </form>
        )}
      </SectionCard>
    </>
  );
}
