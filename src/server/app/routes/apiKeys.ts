import { Hono, type Context } from "hono";
import { createApiKey, listApiKeys, revokeApiKey } from "../../apikeys";
import { AppError } from "../errors";
import { featureLimits } from "../features";
import { owner, v, type AppEnv } from "../http";
import { apiKeyCreateSchema } from "../validation";

/**
 * Dashboard API-key management. OWNER: WP4.
 *   GET    /api/app/api-keys            -> { apiKeys: ApiKeyInfo[], maxKeys }
 *   POST   /api/app/api-keys            { name, scopes, formIds?, expiresInDays? } -> ApiKeyCreated (201, key shown once)
 *   DELETE /api/app/api-keys/:id        revoke
 *
 * Only the workspace owner manages keys (docs/plan/11-feature-parity.md WP6 roles: "owner = team, API keys"):
 * a team member acting in someone else's workspace gets 403, whatever the role guard in router.ts does.
 */
const ownerOnly = (c: Context<AppEnv>) => {
  const acting = owner(c);
  if (acting.id !== c.get("session").user.id) throw new AppError(403, "Only the workspace owner can manage API keys.");
  return acting;
};

export const apiKeyRoutes = new Hono<AppEnv>()
  .get("/api/app/api-keys", async (c) => {
    const o = ownerOnly(c);
    const limits = featureLimits(o.plan).api;
    return c.json({ ok: true as const, apiKeys: await listApiKeys(c.env, o.id), maxKeys: limits.enabled ? limits.maxKeys : 0 });
  })
  .post("/api/app/api-keys", v("json", apiKeyCreateSchema), async (c) => {
    const o = ownerOnly(c);
    const created = await createApiKey(c.env, o, c.req.valid("json"));
    return c.json({ ok: true as const, ...created }, 201);
  })
  .delete("/api/app/api-keys/:id", async (c) => {
    const o = ownerOnly(c);
    const id = c.req.param("id");
    if (!/^key_[0-9A-Z]{26}$/.test(id)) throw new AppError(404, "API key not found.");
    await revokeApiKey(c.env, o.id, id);
    return c.json({ ok: true as const });
  });
