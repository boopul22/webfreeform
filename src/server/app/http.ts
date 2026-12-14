import { zValidator } from "@hono/zod-validator";
import type { Context } from "hono";
import type { z } from "zod";
import type { Session, SessionUser } from "../auth/session";
import type { Env } from "../env";
import type { ActingWorkspace } from "../team";

/** Shared by src/server/app/router.ts and every sub-router in src/server/app/routes/. */
export type AppEnv = { Bindings: Env; Variables: { session: Session; workspace: ActingWorkspace } };

/** zod validation failures become the same { ok:false, error, field } shape as AppError. */
export const v = <T extends z.ZodType, K extends "json" | "query" | "param">(target: K, schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const issue = result.error.issues[0];
      return c.json({ ok: false as const, error: issue?.message ?? "Invalid request.", field: issue?.path.join(".") }, 400);
    }
  });

/**
 * The account whose data a request acts on: the owner of the selected workspace. The workspace middleware in
 * router.ts resolves it once per request (src/server/team.ts resolveWorkspace: X-Workspace-Id header, checked
 * against workspace_members) and enforces the role, so every route that uses owner(c) follows (R-ISO-1).
 */
export const owner = (c: Context<AppEnv>): SessionUser => c.get("workspace")?.owner ?? c.get("session").user;

/** The signed-in user themself (profile, preferences, own account deletion), whatever workspace is selected. */
export const self = (c: Context<AppEnv>): SessionUser => c.get("session").user;

/** The selected workspace and the signed-in user's role in it. */
export const workspace = (c: Context<AppEnv>): ActingWorkspace =>
  c.get("workspace") ?? { owner: c.get("session").user, role: "owner", isOwn: true };
