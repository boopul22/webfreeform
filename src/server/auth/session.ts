import type { Env } from "../env";
import { createAuth } from "./auth";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  plan: string;
  role: string;
}

export interface Session {
  id: string;
  expiresAt: number;
  /** When this session was created (sign-in time), epoch ms. Optional so test stand-ins can leave it out. */
  createdAt?: number;
  user: SessionUser;
}

/** A session of an account inside its deletion grace period: it may only restore the account. */
export interface SessionState {
  session: Session;
  /** Epoch ms of the deletion request, or null for a normal account. */
  deletedAt: number | null;
}

/** Account deletion grace period. Same value as GRACE_PERIOD_DAYS in src/server/purge.ts (a unit test checks). */
export const DELETION_GRACE_MS = 30 * 86_400_000;

/** True while a deletion request can still be undone. */
export const inDeletionGrace = (deletedAt: number, now = Date.now()) => deletedAt > now - DELETION_GRACE_MS;

/**
 * The session plus the account's deletion state. Blocked accounts, and deleted accounts past the grace period,
 * count as signed out. A deleted account inside the grace period gets `deletedAt` set: the dashboard API then
 * refuses everything except POST /api/app/account/restore (see app/router.ts).
 */
export async function getSessionState(req: Request, env: Env, now = Date.now()): Promise<SessionState | null> {
  const auth = createAuth(env, req);
  const res = await auth.api.getSession({ headers: req.headers });
  if (!res) return null;
  const u = res.user as typeof res.user & { plan?: string | null; role?: string | null; status?: string | null };
  if ((u.status ?? "active") !== "active") return null;
  const row = await env.DB.prepare(`SELECT deleted_at FROM users WHERE id = ?1`).bind(u.id).first<{ deleted_at: number | null }>();
  if (!row) return null;
  if (row.deleted_at && !inDeletionGrace(row.deleted_at, now)) return null;
  return {
    session: {
      id: res.session.id,
      expiresAt: new Date(res.session.expiresAt).getTime(),
      createdAt: new Date(res.session.createdAt).getTime(),
      user: { id: u.id, email: u.email, name: u.name || null, plan: u.plan ?? "free", role: u.role ?? "user" },
    },
    deletedAt: row.deleted_at ?? null,
  };
}

/**
 * Contract for other lanes: the signed-in dashboard user for a request, or null.
 * Backed by Better Auth (cookie wff_session, sessions table). Blocked or deleted accounts count as signed out.
 */
export async function getSession(req: Request, env: Env): Promise<Session | null> {
  const state = await getSessionState(req, env);
  if (!state || state.deletedAt) return null;
  return state.session;
}

export async function destroyAllSessions(env: Env, userId: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(userId).run();
}
