import { Hono } from "hono";
import { requestFilesOrigin } from "../../uploads";
import { signDownload, UPLOAD_ID_RE } from "../../uploads/sign";
import { notFound } from "../errors";
import { owner, type AppEnv } from "../http";

/**
 * Dashboard file access. OWNER: WP2.
 *   GET /api/app/forms/:id/submissions/:sid/files/:uid  -> 302 to a fresh signed /files/:token URL (ownership checked first)
 *
 * The signed link lives 5 minutes, so a copied URL from the browser history is soon useless. Other people's files
 * get 404, never 403 (T55): the join through forms.owner_id is the check, not the unguessable ids.
 */
export const uploadAppRoutes = new Hono<AppEnv>().get("/api/app/forms/:id/submissions/:sid/files/:uid", async (c) => {
  const { id, sid, uid } = c.req.param();
  if (!UPLOAD_ID_RE.test(uid)) throw notFound("File not found.");
  const row = await c.env.DB.prepare(
    `SELECT u.id FROM uploads u
       JOIN forms f ON f.id = u.form_id
       JOIN submissions s ON s.id = u.submission_id
      WHERE u.id = ?1 AND u.submission_id = ?2 AND u.form_id = ?3 AND f.owner_id = ?4 AND s.owner_id = ?4
        AND f.deleted_at IS NULL AND u.status = 'attached' AND (u.expires_at IS NULL OR u.expires_at > ?5)`,
  )
    .bind(uid, sid, id, owner(c).id, Date.now())
    .first<{ id: string }>();
  if (!row) throw notFound("File not found.");
  const token = await signDownload(c.env, id, uid, "app");
  c.header("Referrer-Policy", "no-referrer");
  return c.redirect(`${requestFilesOrigin(c.env, c.req.url)}/files/${token}`, 302);
});
