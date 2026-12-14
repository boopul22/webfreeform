import { useInfiniteQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useId } from "react";
import { api, type DeliveryRecord, type IntegrationSummary } from "../../lib/api";
import { qk } from "../../lib/queries";
import { cn, fmtDate, fmtRelative } from "../../lib/utils";
import { ErrorCard, LoadingCard } from "../app/States";
import { Badge, StatusText } from "../ui/badge";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { integrationLabel, TYPE_NAME } from "./meta";

const ALL = "all";

function Status({ d }: { d: DeliveryRecord }) {
  if (d.status === "sent") return <StatusText>Sent</StatusText>;
  if (d.status === "retrying" && d.attempts === 0) return <StatusText tone="off">Queued</StatusText>;
  if (d.status === "retrying")
    return (
      <Badge variant="warning" dot>
        Retrying
      </Badge>
    );
  if (d.status === "skipped")
    return (
      <Badge variant="neutral" dot>
        Skipped
      </Badge>
    );
  return (
    <Badge variant="danger" dot>
      Failed
    </Badge>
  );
}

/**
 * Delivery log: every attempt to every integration of this form, newest first, filterable by integration.
 * Shows the host and status only (never a URL that could hold a secret).
 */
export function DeliveryLog({
  formId,
  integrations,
  filter,
  onFilter,
}: {
  formId: string;
  integrations: IntegrationSummary[];
  filter: string | null;
  onFilter: (id: string | null) => void;
}) {
  const selectId = useId();
  const q = useInfiniteQuery({
    queryKey: qk.deliveries(formId, filter ?? undefined),
    queryFn: ({ pageParam }) => api.integrations.deliveries(formId, { cursor: pageParam || undefined, integrationId: filter ?? undefined }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Keep the log moving while something is queued or retrying.
    refetchInterval: (query) =>
      query.state.data?.pages.some((p) => p.items.some((d) => d.status === "retrying" && (d.attempts === 0 || (d.nextRetryAt ?? 0) < Date.now() + 120_000)))
        ? 5000
        : false,
  });
  const byId = new Map(integrations.map((i) => [i.id, i]));
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full min-w-0 sm:w-72">
          <label htmlFor={selectId} className="mb-1.5 block text-sm font-[510] text-mist">
            Integration
          </label>
          <Select value={filter ?? ALL} onValueChange={(v) => onFilter(v === ALL ? null : v)}>
            <SelectTrigger id={selectId} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All integrations</SelectItem>
              {integrations.map((i) => (
                <SelectItem key={i.id} value={i.id}>
                  {TYPE_NAME[i.type]}: {integrationLabel(i)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="secondary" size="xs" onClick={() => void q.refetch()} disabled={q.isFetching}>
          <RefreshCw className={cn(q.isFetching && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {q.isPending ? (
        <LoadingCard rows={3} />
      ) : q.isError ? (
        <ErrorCard error={q.error} retry={() => void q.refetch()} />
      ) : items.length === 0 ? (
        <p className="rounded-[8px] border border-dashed border-white/[0.08] px-4 py-6 text-center text-sm/5 text-fog">
          Nothing sent yet. Deliveries show up here after the next submission, or press Send test.
        </p>
      ) : (
        <ul className="divide-y divide-white/[0.06] border-y border-white/[0.06]" aria-label="Deliveries">
          {items.map((d) => {
            const i = d.integrationId ? byId.get(d.integrationId) : undefined;
            return (
              <li key={d.id} className="py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Status d={d} />
                  <span className="min-w-0 flex-1 truncate text-sm/5 text-bone">
                    {i ? `${TYPE_NAME[i.type]}: ${integrationLabel(i)}` : (d.target ?? d.channel)}
                    {d.submissionId === null && <span className="ml-2 text-[12.5px] text-ash">Test</span>}
                  </span>
                  <time className="text-[12.5px] whitespace-nowrap text-fog tabular-nums" dateTime={new Date(d.updatedAt).toISOString()} title={fmtDate(d.updatedAt)}>
                    {fmtRelative(d.updatedAt)}
                  </time>
                </div>
                <p className="mt-1 text-[12.5px]/4 text-fog tabular-nums">
                  {[
                    d.target,
                    d.responseCode !== null ? `HTTP ${d.responseCode}` : null,
                    d.durationMs !== null ? `${d.durationMs} ms` : null,
                    d.attempts > 1 ? `${d.attempts} tries` : null,
                    d.status === "retrying" && d.attempts > 0 && d.nextRetryAt ? `next try ${fmtDate(d.nextRetryAt)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {d.error && <p className="mt-1 text-[12.5px]/4 break-words text-soft-red/90">{d.error}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {q.hasNextPage && (
        <Button variant="secondary" size="sm" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}
