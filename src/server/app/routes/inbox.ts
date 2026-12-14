import { Hono, type Context } from "hono";
import { z } from "zod";
import { LIMITS } from "../../parse";
import { exportJson } from "../csv";
import { owner, self, v, workspace, type AppEnv } from "../http";
import { addNote, deleteNote, getInsights, NOTE_MAX, setFlags, updateSubmission, type NoteViewer } from "../inbox";

/**
 * Inbox upgrade (W1-C). Roles come from src/server/team.ts requiredRole: reads are open to members; notes are
 * open to members (deleting someone else's note is checked in inbox.ts); every other write needs an admin.
 *
 *   GET    /api/app/forms/:id/insights?tz=<minutes east of UTC>      per-day counts, top countries and sources
 *   POST   /api/app/forms/:id/submissions/flags  { ids, starred?, archived?, read? }
 *   PATCH  /api/app/forms/:id/submissions/:sid   { fields?, leadStatus?, assigneeUserId?, followUpAt? }
 *   POST   /api/app/forms/:id/submissions/:sid/notes            { body }
 *   DELETE /api/app/forms/:id/submissions/:sid/notes/:nid
 *   GET    /api/app/forms/:id/export.json?view&fields&ids       same rules as export.csv
 */

const SUB_ID = z.string().regex(/^sub_[0-9A-Z]{26}$/);
const ms = z.coerce.number().int().min(0).max(2 ** 48 - 1);

/** Filters accepted by GET /api/app/forms/:id/submissions (on top of view, cursor and q). */
export const listFilterQuery = z.object({
  show: z.enum(["all", "unread", "starred", "archived"]).optional(),
  from: ms.optional(),
  to: ms.optional(),
  field: z.string().max(LIMITS.maxNameLength).optional(),
  fieldQ: z.string().max(100).optional(),
  lead: z.enum(["new", "contacted", "qualified", "won", "lost", "none"]).optional(),
  assignee: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
});

/** The signed-in user and their role in the selected workspace, for note permissions. */
export const noteViewer = (c: Context<AppEnv>): NoteViewer => ({ userId: self(c).id, role: workspace(c).role });

const editor = (c: Context<AppEnv>) => {
  const u = self(c);
  return { id: u.id, name: u.name, email: u.email };
};

const flagsBody = z
  .object({ ids: z.array(SUB_ID).min(1).max(100), starred: z.boolean().optional(), archived: z.boolean().optional(), read: z.boolean().optional() })
  .refine((b) => b.starred !== undefined || b.archived !== undefined || b.read !== undefined, { message: "Nothing to change." });

const patchBody = z.object({
  fields: z.record(z.string().max(LIMITS.maxNameLength), z.string().max(LIMITS.maxValueLength)).optional(),
  leadStatus: z.enum(["new", "contacted", "qualified", "won", "lost"]).nullable().optional(),
  assigneeUserId: z.string().max(64).nullable().optional(),
  followUpAt: z.string().max(10).nullable().optional(),
});

const list = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);

export const inboxRoutes = new Hono<AppEnv>()
  .get("/api/app/forms/:id/insights", v("query", z.object({ tz: z.coerce.number().int().min(-840).max(840).optional() })), async (c) => {
    const insights = await getInsights(c.env, owner(c).id, c.req.param("id"), c.req.valid("query").tz ?? 0);
    return c.json({ ok: true as const, insights });
  })
  .post("/api/app/forms/:id/submissions/flags", v("json", flagsBody), async (c) => {
    const { ids, ...patch } = c.req.valid("json");
    return c.json({ ok: true as const, ...(await setFlags(c.env, owner(c).id, c.req.param("id"), ids, patch)) });
  })
  .patch("/api/app/forms/:id/submissions/:sid", v("json", patchBody), async (c) => {
    const res = await updateSubmission(c.env, owner(c).id, c.req.param("id"), c.req.param("sid"), c.req.valid("json"), editor(c));
    return c.json({ ok: true as const, ...res });
  })
  .post("/api/app/forms/:id/submissions/:sid/notes", v("json", z.object({ body: z.string().max(NOTE_MAX * 2) })), async (c) => {
    const note = await addNote(c.env, owner(c).id, c.req.param("id"), c.req.param("sid"), editor(c), c.req.valid("json").body, noteViewer(c));
    return c.json({ ok: true as const, note }, 201);
  })
  .delete("/api/app/forms/:id/submissions/:sid/notes/:nid", async (c) => {
    await deleteNote(c.env, owner(c).id, c.req.param("id"), c.req.param("sid"), c.req.param("nid"), noteViewer(c));
    return c.json({ ok: true as const });
  })
  .get(
    "/api/app/forms/:id/export.json",
    v("query", z.object({ view: z.enum(["inbox", "spam"]).optional(), fields: z.string().max(4000).optional(), ids: z.string().max(3100).optional() })),
    async (c) => {
      const q = c.req.valid("query");
      const { body, filename } = await exportJson(c.env, owner(c).id, c.req.param("id"), q.view === "spam", { fields: list(q.fields), ids: list(q.ids) });
      return c.body(body, 200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
      });
    },
  );
