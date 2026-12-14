import { Suspense } from "react";
import { Outlet } from "react-router";
import { PillNav } from "../../components/app/PillNav";
import { LoadingCard, PageHeader } from "../../components/app/States";
import { SettingsColumn } from "../../components/app/Status";
import type { TeamRole } from "../../lib/api";
import { useMe } from "../../lib/queries";

/** `min`: the lowest team role that sees the tab (the server refuses the same routes for lower roles). */
const TABS: { to: string; label: string; min: TeamRole }[] = [
  { to: "profile", label: "Profile", min: "member" },
  { to: "emails", label: "Linked emails", min: "admin" },
  { to: "team", label: "Team", min: "member" },
  { to: "billing", label: "Billing & usage", min: "member" },
  { to: "api-keys", label: "API keys", min: "owner" },
  { to: "preferences", label: "Preferences", min: "member" },
  { to: "security", label: "Security", min: "member" },
];
const RANK: Record<TeamRole, number> = { member: 1, admin: 2, owner: 3 };

export default function AccountLayout() {
  const me = useMe();
  const role = me.data?.workspace.role ?? "owner";
  const tabs = TABS.filter((t) => RANK[role] >= RANK[t.min]);
  return (
    <>
      <PageHeader title="Account" />
      <SettingsColumn>
        <PillNav label="Account sections" className="mb-0 pb-8 max-sm:mb-0" items={tabs.map((t) => ({ to: `/account/${t.to}`, label: t.label }))} />
        <Suspense fallback={<LoadingCard />}>
          <Outlet />
        </Suspense>
      </SettingsColumn>
    </>
  );
}
