import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ApiKeyAuth } from "../apikeys";
import type { Env } from "../env";
import type { V1Error, V1ErrorCode } from "../app/types";

/** Hono env for /v1: the authenticated key is set by the auth middleware. */
export type V1Env = { Bindings: Env; Variables: { apiKey: ApiKeyAuth; ipHash: string | null } };
export type V1Context = Context<V1Env>;

/** An error the /v1 router turns into { error: { code, message } }. Never carries internals. */
export class V1Failure extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: V1ErrorCode,
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

export const v1Error = (status: ContentfulStatusCode, code: V1ErrorCode, message: string, retryAfter?: number) =>
  new V1Failure(status, code, message, retryAfter);

export function errorResponse(c: Context, err: V1Failure) {
  if (err.retryAfter !== undefined) c.header("Retry-After", String(Math.max(1, Math.ceil(err.retryAfter))));
  if (err.status === 401) c.header("WWW-Authenticate", 'Bearer realm="v1"');
  const body: V1Error = { error: { code: err.code, message: err.message } };
  return c.json(body, err.status);
}

/** The origin download links are built on: the host the API was called on (D4: downloads are served from the API host). */
export const apiOrigin = (c: V1Context) => (c.env.API_HOST ? `https://${c.env.API_HOST}` : new URL(c.req.url).origin);

export const notFoundError = (what = "Not found.") => v1Error(404, "not_found", what);

/** Run after the response when the runtime allows it (Workers); tests without an execution context just await. */
export function later(c: Context, p: Promise<unknown>) {
  const safe = p.catch((e) => console.error("v1 background task failed", e instanceof Error ? e.message : String(e)));
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    void safe;
  }
}
