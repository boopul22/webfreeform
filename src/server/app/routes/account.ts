import { Hono } from "hono";
import { z } from "zod";
import { appOrigin } from "../../auth/urls";
import { acceptInvite, createInvite, getTeam, removeMember, renameWorkspace, revokeInvite, setMemberRole } from "../../team";
import { getPreferences, listSuppressions, restoreAccount, updatePreferences } from "../account";
import { owner, self, v, workspace, type AppEnv } from "../http";
import { inviteSchema, memberPatchSchema, preferencesSchema, teamPatchSchema } from "../validation";

/**
 * Account extras. OWNER: WP6. Role checks happen in the workspace guard (router.ts, team.ts requiredRole);
 * personal routes use self(c), workspace routes owner(c).
 *   GET/PATCH /api/app/preferences                 Preferences (self)
 *   GET       /api/app/team                        TeamData (any role; invites only for the owner)
 *   PATCH     /api/app/team                        { workspaceName } (owner)
 *   POST      /api/app/team/invites                { email, role } -> { invite: TeamInvite } (owner)
 *   DELETE    /api/app/team/invites/:id            (owner)
 *   PATCH     /api/app/team/members/:userId        { role } (owner)
 *   DELETE    /api/app/team/members/:userId        (owner, or the member themself: leave)
 *   POST      /api/app/team/invites/accept         { token } -> { ownerId } (self)
 *   GET       /api/app/suppressions                -> { entries: SuppressionEntry[] } (admin)
 *   POST      /api/app/account/restore             cancel a pending deletion (inside the 30-day grace period)
 */
const idParam = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);

export const accountRoutes = new Hono<AppEnv>()
  .get("/api/app/preferences", async (c) => c.json({ ok: true as const, preferences: await getPreferences(c.env, self(c).id) }))
  .patch("/api/app/preferences", v("json", preferencesSchema), async (c) => {
    const preferences = await updatePreferences(c.env, self(c).id, c.req.valid("json"));
    return c.json({ ok: true as const, preferences });
  })

  .get("/api/app/team", async (c) => c.json({ ok: true as const, ...(await getTeam(c.env, workspace(c))) }))
  .patch("/api/app/team", v("json", teamPatchSchema), async (c) => {
    await renameWorkspace(c.env, owner(c).id, c.req.valid("json").workspaceName);
    return c.json({ ok: true as const });
  })
  .post("/api/app/team/invites/accept", v("json", z.object({ token: z.string().max(100) })), async (c) => {
    return c.json({ ok: true as const, ...(await acceptInvite(c.env, self(c), c.req.valid("json").token)) });
  })
  .post("/api/app/team/invites", v("json", inviteSchema), async (c) => {
    const invite = await createInvite(c.env, appOrigin(c.env, c.req.raw), workspace(c), self(c), c.req.valid("json"));
    return c.json({ ok: true as const, invite }, 201);
  })
  .delete("/api/app/team/invites/:id", v("param", z.object({ id: idParam })), async (c) => {
    await revokeInvite(c.env, owner(c).id, c.req.valid("param").id);
    return c.json({ ok: true as const });
  })
  .patch("/api/app/team/members/:userId", v("param", z.object({ userId: idParam })), v("json", memberPatchSchema), async (c) => {
    await setMemberRole(c.env, owner(c).id, c.req.valid("param").userId, c.req.valid("json").role);
    return c.json({ ok: true as const });
  })
  .delete("/api/app/team/members/:userId", v("param", z.object({ userId: idParam })), async (c) => {
    await removeMember(c.env, workspace(c), self(c).id, c.req.valid("param").userId);
    return c.json({ ok: true as const });
  })

  .get("/api/app/suppressions", async (c) => c.json({ ok: true as const, entries: await listSuppressions(c.env, owner(c).id) }))

  .post("/api/app/account/restore", async (c) => {
    await restoreAccount(c.env, self(c).id);
    return c.json({ ok: true as const });
  });
