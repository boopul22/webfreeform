import { Hono, type Context } from "hono";
import { z } from "zod";
import { approveRequest, denyRequest, describeRequest, disconnectApp, issuerOrigin, listConnectedApps } from "../../oauth/core";
import { workspaceName } from "../../team";
import { AppError } from "../errors";
import { API_SCOPES } from "../features";
import { owner, self, v, type AppEnv } from "../http";

/**
 * Dashboard side of MCP OAuth (src/server/oauth/core.ts).
 *   GET    /api/app/oauth/requests/:handle           consent page data
 *   POST   /api/app/oauth/requests/:handle/approve   { scopes } -> { redirectTo }
 *   POST   /api/app/oauth/requests/:handle/deny      -> { redirectTo }
 *   GET    /api/app/connected-apps                   -> { apps: ConnectedApp[] }
 *   DELETE /api/app/connected-apps/:id               disconnect (revokes the grant and its tokens)
 *
 * Consent always connects the signed-in user's OWN workspace, whatever workspace the dashboard has selected:
 * only a workspace owner may manage API keys, and a user is owner only of their own workspace. So a team member
 * can never connect someone else's workspace. The role guard treats these routes as "self" (router/team.ts),
 * and the handlers use self(c), never owner(c). Approve and deny are same-origin JSON POSTs behind the CSRF guard.
 *
 * Connected apps belong with API keys: owner only, like /api/app/api-keys.
 */

const ownerOnly = (c: Context<AppEnv>) => {
  const acting = owner(c);
  if (acting.id !== c.get("session").user.id) throw new AppError(403, "Only the workspace owner can manage connected apps.");
  return acting;
};

const approveBody = z.object({ scopes: z.array(z.enum(API_SCOPES as unknown as [string, ...string[]])).max(10) });

export const oauthAppRoutes = new Hono<AppEnv>()
  .get("/api/app/oauth/requests/:handle", async (c) => {
    const me = self(c);
    const info = await describeRequest(c.env, me, await workspaceName(c.env, me), c.req.param("handle"));
    return c.json({ ok: true as const, request: info });
  })
  .post("/api/app/oauth/requests/:handle/approve", v("json", approveBody), async (c) => {
    const me = self(c);
    const res = await approveRequest(c.env, me, c.req.param("handle"), c.req.valid("json").scopes, issuerOrigin(c.env, c.req.raw));
    return c.json({ ok: true as const, ...res });
  })
  .post("/api/app/oauth/requests/:handle/deny", async (c) => {
    const res = await denyRequest(c.env, c.req.param("handle"), issuerOrigin(c.env, c.req.raw));
    return c.json({ ok: true as const, ...res });
  })
  .get("/api/app/connected-apps", async (c) => {
    const o = ownerOnly(c);
    return c.json({ ok: true as const, apps: await listConnectedApps(c.env, o.id) });
  })
  .delete("/api/app/connected-apps/:id", async (c) => {
    const o = ownerOnly(c);
    const id = c.req.param("id");
    if (!/^key_[0-9A-Z]{26}$/.test(id)) throw new AppError(404, "Connected app not found.");
    await disconnectApp(c.env, o.id, id);
    return c.json({ ok: true as const });
  });
