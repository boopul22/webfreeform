import { Hono } from "hono";
import { z } from "zod";
import { MAX_REORDER, reorderForms } from "../forms";
import { owner, v, type AppEnv } from "../http";

const FORM_ID_RE = /^frm_[0-9A-Za-z]{1,40}$/;
const orderBody = z.object({
  ids: z.array(z.string().regex(FORM_ID_RE, "Invalid form id.")).min(1, "Send at least one form.").max(MAX_REORDER),
});

/**
 * Forms list extras. OWNER: WP5.
 *   PUT /api/app/forms/order   { ids: string[] }  drag-and-drop order (forms.sort_order)
 */
export const formExtraRoutes = new Hono<AppEnv>().put("/api/app/forms/order", v("json", orderBody), async (c) => {
  return c.json({ ok: true as const, ...(await reorderForms(c.env, owner(c).id, c.req.valid("json").ids)) });
});
