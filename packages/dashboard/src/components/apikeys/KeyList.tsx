import { KeyRound } from "lucide-react";
import { ConfirmDialog } from "../app/ConfirmDialog";
import { EdgeList, EdgeRow, RowIcon } from "../app/List";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import type { ApiKeyInfo, FormSummary } from "../../lib/api";
import { count, fmtDate, fmtRelative } from "../../lib/utils";
import { SCOPE_LABEL } from "./labels";

const ORDER = ["submissions:read", "forms:read", "submissions:write"] as const;

function formsText(k: ApiKeyInfo, forms: FormSummary[] | undefined) {
  if (k.formIds === null) return "All forms";
  if (k.formIds.length === 1) {
    const f = forms?.find((x) => x.id === k.formIds![0]);
    return f ? f.name : "1 form";
  }
  return count(k.formIds.length, "form");
}

export function KeyList({
  keys,
  forms,
  revoke,
  revokingId,
}: {
  keys: ApiKeyInfo[];
  forms: FormSummary[] | undefined;
  revoke: (id: string) => Promise<unknown>;
  revokingId: string | null;
}) {
  const now = Date.now();
  return (
    <EdgeList label="API keys">
      {keys.map((k) => {
        const revoked = k.revokedAt !== null;
        const expired = !revoked && k.expiresAt !== null && k.expiresAt <= now;
        const live = !revoked && !expired;
        return (
          <EdgeRow key={k.id} twoLine className="hover:bg-transparent active:bg-transparent">
            <RowIcon className={live ? undefined : "text-ash"}>
              <KeyRound />
            </RowIcon>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className={live ? "min-w-0 truncate text-sm/5 font-[510] text-bone" : "min-w-0 truncate text-sm/5 font-[510] text-fog"} dir="auto" title={k.name}>
                  {k.name}
                </span>
                {revoked && <Badge variant="neutral">Revoked</Badge>}
                {expired && <Badge variant="neutral">Expired</Badge>}
              </div>
              <p className="mt-0.5 font-mono text-[12.5px]/5 text-fog" aria-label={`Key starts with ${k.prefix}`}>
                {k.prefix}…
              </p>
              <p className="mt-0.5 text-[13px]/5 text-fog">
                {ORDER.filter((s) => k.scopes.includes(s))
                  .map((s) => SCOPE_LABEL[s])
                  .join(", ")}{" "}
                · <span dir="auto">{formsText(k, forms)}</span>
              </p>
              <p className="mt-0.5 text-[13px]/5 text-fog">
                Created {fmtDate(k.createdAt, false)} · {k.lastUsedAt ? `Last used ${fmtRelative(k.lastUsedAt).toLowerCase()}` : "Never used"}
                {revoked
                  ? ` · Revoked ${fmtDate(k.revokedAt, false)}`
                  : k.expiresAt
                    ? ` · ${expired ? "Expired" : "Expires"} ${fmtDate(k.expiresAt, false)}`
                    : ""}
              </p>
            </div>
            {live && (
              <div className="icon-line">
                <ConfirmDialog
                  trigger={
                    <Button size="sm" variant="secondary" aria-label={`Revoke ${k.name}`}>
                      Revoke
                    </Button>
                  }
                  title="Revoke this key?"
                  description={
                    <>
                      Anything that uses &quot;<span dir="auto">{k.name}</span>&quot; stops working within a minute. You can&apos;t undo this.
                    </>
                  }
                  confirmLabel="Revoke key"
                  pending={revokingId === k.id}
                  onConfirm={() => revoke(k.id)}
                />
              </div>
            )}
          </EdgeRow>
        );
      })}
    </EdgeList>
  );
}
