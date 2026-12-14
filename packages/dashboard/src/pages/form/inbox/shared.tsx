import { useQuery } from "@tanstack/react-query";
import { Badge, type BadgeVariant } from "../../../components/ui/badge";
import { api, type LeadStatus, type TeamMember } from "../../../lib/api";
import { qk, useMe } from "../../../lib/queries";
import { cn } from "../../../lib/utils";

/** Plain words and pill colours for lead status (brand palette: lime and greys; red/amber stay for real warnings). */
export const LEAD_LABEL: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  won: "Won",
  lost: "Lost",
};
const LEAD_VARIANT: Record<LeadStatus, BadgeVariant> = {
  new: "info",
  contacted: "lavender",
  qualified: "iris",
  won: "success",
  lost: "neutral",
};

export function LeadPill({ status, className }: { status: LeadStatus; className?: string }) {
  return (
    <Badge variant={LEAD_VARIANT[status]} dot className={cn(status === "lost" && "line-through decoration-fog/60", className)}>
      {LEAD_LABEL[status]}
    </Badge>
  );
}

/** What the signed-in user may do in this workspace's inbox (the server enforces the same rules). */
export function useInboxAccess() {
  const me = useMe();
  const role = me.data?.workspace.role ?? "member";
  const inbox = me.data?.features.inbox;
  const canEdit = role !== "member";
  return {
    role,
    userId: me.data?.user.id ?? null,
    canEdit,
    notes: inbox?.notes ?? false,
    leads: inbox?.leads ?? false,
    leadsEditable: canEdit && (inbox?.leads ?? false),
    edit: canEdit && (inbox?.edit ?? false),
    insights: inbox?.insights ?? false,
    teamEnabled: me.data?.features.team.enabled ?? false,
    ownerId: me.data?.workspace.ownerId,
  };
}

/** People a submission can be assigned to: the workspace owner and its members (same cache entry as the Team page). */
export function useAssignees(): TeamMember[] {
  const me = useMe();
  const enabled = !!me.data && me.data.features.team.enabled;
  const team = useQuery({ queryKey: [...qk.team, me.data?.workspace.ownerId], queryFn: api.team.get, enabled, staleTime: 60_000 });
  if (team.data) return team.data.members;
  if (!me.data) return [];
  // No team (or still loading): the signed-in user in their own workspace.
  return me.data.workspace.role === "owner"
    ? [{ userId: me.data.user.id, email: me.data.user.email, name: me.data.user.name, role: "owner", joinedAt: 0 }]
    : [];
}

export const personName = (m: Pick<TeamMember, "name" | "email"> | undefined) => (m ? m.name || m.email : "Former member");

let regions: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  try {
    regions ??= new Intl.DisplayNames(undefined, { type: "region" });
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Local date 'YYYY-MM-DD' for a date input. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** A 'YYYY-MM-DD' follow-up date for display, without a time-zone shift. */
export function fmtDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const isOverdue = (day: string | null) => !!day && day < isoDay(new Date());
