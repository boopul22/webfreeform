import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlugZap } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "../../lib/api";
import { qk } from "../../lib/queries";
import { fmtDate, fmtRelative } from "../../lib/utils";
import { ConfirmDialog } from "../app/ConfirmDialog";
import { EdgeList, EdgeRow, RowIcon } from "../app/List";
import { ErrorCard, LoadingCard } from "../app/States";
import { SectionCard } from "../app/Status";
import { Button } from "../ui/button";
import { SCOPE_LABEL } from "./labels";

const ORDER = ["submissions:read", "forms:read", "submissions:write"] as const;

/**
 * Apps connected to the MCP server by signing in (OAuth), such as Claude or Cursor. Each one is a grant with the
 * permissions chosen on the consent page. Disconnect revokes the grant and every token at once.
 */
export function ConnectedApps() {
  const qc = useQueryClient();
  const apps = useQuery({ queryKey: qk.connectedApps, queryFn: api.connectedApps.list });
  const disconnect = useMutation({
    mutationFn: (id: string) => api.connectedApps.disconnect(id),
    onSuccess: () => {
      toast.success("App disconnected");
      qc.invalidateQueries({ queryKey: qk.connectedApps });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const list = apps.data?.apps;

  return (
    <SectionCard title="Connected apps" description="Apps you allowed to use your forms by signing in, instead of with a key. Disconnect one to stop it straight away.">
      {apps.isLoading ? (
        <LoadingCard rows={2} />
      ) : apps.isError ? (
        <ErrorCard error={apps.error} retry={() => apps.refetch()} />
      ) : list && list.length === 0 ? (
        <p className="text-[13px]/5 text-fog">No connected apps yet. When an AI app such as Claude or Cursor asks to connect, you approve it here in the dashboard.</p>
      ) : list ? (
        <EdgeList label="Connected apps">
          {list.map((a) => (
            <EdgeRow key={a.id} twoLine className="hover:bg-transparent active:bg-transparent">
              <RowIcon>
                <PlugZap />
              </RowIcon>
              <div className="min-w-0 flex-1">
                <span className="block min-w-0 truncate text-sm/5 font-[510] text-bone" dir="auto" title={a.name}>
                  {a.name}
                </span>
                <p className="mt-0.5 text-[13px]/5 text-fog">
                  {ORDER.filter((s) => a.scopes.includes(s))
                    .map((s) => SCOPE_LABEL[s])
                    .join(", ")}{" "}
                  · All forms
                </p>
                <p className="mt-0.5 text-[13px]/5 text-fog">
                  Connected {fmtDate(a.createdAt, false)} · {a.lastUsedAt ? `Last used ${fmtRelative(a.lastUsedAt).toLowerCase()}` : "Never used"}
                </p>
              </div>
              <div className="icon-line">
                <ConfirmDialog
                  trigger={
                    <Button size="sm" variant="secondary" aria-label={`Disconnect ${a.name}`}>
                      Disconnect
                    </Button>
                  }
                  title="Disconnect this app?"
                  description={
                    <>
                      &quot;<span dir="auto">{a.name}</span>&quot; loses access at once. To use it again, connect it again from the app.
                    </>
                  }
                  confirmLabel="Disconnect"
                  pending={disconnect.isPending && disconnect.variables === a.id}
                  onConfirm={() => disconnect.mutateAsync(a.id)}
                />
              </div>
            </EdgeRow>
          ))}
        </EdgeList>
      ) : null}
    </SectionCard>
  );
}
