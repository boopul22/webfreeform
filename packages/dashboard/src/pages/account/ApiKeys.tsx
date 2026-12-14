import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, KeyRound, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConnectedApps } from "../../components/apikeys/ConnectedApps";
import { KeyList } from "../../components/apikeys/KeyList";
import { KeyReveal } from "../../components/apikeys/KeyReveal";
import { McpCard } from "../../components/apikeys/McpCard";
import { NewKeyForm } from "../../components/apikeys/NewKeyForm";
import { API_DOCS_PATH } from "../../components/apikeys/labels";
import { EmptyState, ErrorCard, LoadingCard } from "../../components/app/States";
import { ProTag, SectionCard } from "../../components/app/Status";
import { Button } from "../../components/ui/button";
import { api, errorMessage, type ApiKeyCreated } from "../../lib/api";
import { qk, useForms, useMe } from "../../lib/queries";
import { siteUrl } from "../../lib/site";

const LINK = "text-mist underline-offset-2 transition-colors duration-150 ease-[ease] hover:text-paper hover:underline";

export default function ApiKeys() {
  const me = useMe();
  const isOwner = (me.data?.workspace.role ?? "owner") === "owner";
  const enabled = !!me.data?.features.api.enabled;
  const keys = useQuery({ queryKey: qk.apiKeys, queryFn: api.apiKeys.list, enabled: isOwner && enabled });
  const forms = useForms();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const newBtn = useRef<HTMLButtonElement>(null);
  // The "New API key" button is hidden while the form or the new key is open; focus returns to it once it is back.
  const [restoreFocus, setRestoreFocus] = useState(false);
  const refocusNew = () => setRestoreFocus(true);

  const revoke = useMutation({
    mutationFn: (id: string) => api.apiKeys.revoke(id),
    onSuccess: () => {
      toast.success("Key revoked");
      qc.invalidateQueries({ queryKey: qk.apiKeys });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const busy = open || created !== null;
  useEffect(() => {
    if (restoreFocus && !busy) {
      newBtn.current?.focus();
      setRestoreFocus(false);
    }
  }, [restoreFocus, busy]);

  if (me.isLoading) return <LoadingCard />;
  if (me.isError || !me.data) return <ErrorCard error={me.error} retry={() => me.refetch()} />;

  const docs = (
    <a href={siteUrl(API_DOCS_PATH)} className={`-my-2 inline-flex min-h-10 items-center gap-2 text-sm/5 sm:min-h-0 ${LINK}`}>
      <BookOpen className="size-4 text-fog" aria-hidden="true" /> API documentation
    </a>
  );

  if (!isOwner) {
    return (
      <SectionCard title="API keys" description="Only the workspace owner can create and revoke API keys.">
        {docs}
      </SectionCard>
    );
  }
  if (!enabled) {
    return (
      <SectionCard title="API keys" badge={<ProTag withLink />} description="Read and create submissions from your own server, with keys you can revoke at any time.">
        {docs}
      </SectionCard>
    );
  }

  const list = keys.data?.apiKeys;
  const maxKeys = keys.data?.maxKeys ?? me.data.features.api.maxKeys;
  const now = Date.now();
  const active = list?.filter((k) => k.revokedAt === null && (k.expiresAt === null || k.expiresAt > now)).length ?? 0;
  const atLimit = active >= maxKeys;

  return (
    <>
      <SectionCard
        title="API keys"
        description="Read your submissions and send new ones from your own server. A key is shown once, and you can revoke it at any time."
        footer={
          !busy && (
            <>
              {list && atLimit && <p className="mr-auto text-[13px]/5 text-fog">You&apos;ve reached {maxKeys} active keys. Revoke one to make another.</p>}
              <Button ref={newBtn} onClick={() => setOpen(true)} disabled={!list || atLimit}>
                <Plus aria-hidden="true" /> New API key
              </Button>
            </>
          )
        }
      >
        {open && (
          <NewKeyForm
            forms={forms.data?.forms ?? []}
            allowedScopes={me.data.features.api.scopes}
            onCancel={() => {
              setOpen(false);
              refocusNew();
            }}
            onCreated={(c) => {
              setOpen(false);
              setCreated(c);
              qc.invalidateQueries({ queryKey: qk.apiKeys });
            }}
          />
        )}
        {created && (
          <KeyReveal
            name={created.apiKey.name}
            value={created.key}
            onDone={() => {
              setCreated(null);
              refocusNew();
            }}
          />
        )}
        {keys.isLoading ? (
          <LoadingCard rows={2} />
        ) : keys.isError ? (
          <ErrorCard error={keys.error} retry={() => keys.refetch()} />
        ) : list && list.length === 0 ? (
          !busy && (
            <EmptyState icon={<KeyRound />} title="No API keys yet">
              Make a key to read submissions from your own code, or to send them from your server.
            </EmptyState>
          )
        ) : list ? (
          <>
            <p className="text-[13px]/5 text-fog">
              {active} of {maxKeys} active keys
            </p>
            <KeyList keys={list} forms={forms.data?.forms} revoke={(id) => revoke.mutateAsync(id)} revokingId={revoke.isPending ? (revoke.variables ?? null) : null} />
          </>
        ) : null}
      </SectionCard>

      <SectionCard title="Keep keys on your server" description="Anyone with a key can read your submissions. Never put one in a web page, an app or a public repository.">
        <ul className="max-w-[65ch] list-disc space-y-1.5 pl-5 text-[13px]/5 text-fog marker:text-ash">
          <li>
            Send the key in the <code className="font-mono text-[12.5px] text-mist">Authorization: Bearer</code> header.
          </li>
          <li>A key that shows up in a URL is revoked straight away, and the request is refused.</li>
          <li>Each key can make {me.data.features.api.requestsPerHour.toLocaleString()} requests an hour.</li>
        </ul>
        {docs}
      </SectionCard>

      <ConnectedApps />

      <McpCard />
    </>
  );
}
