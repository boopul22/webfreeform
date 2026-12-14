import { describe, expect, it } from "vitest";
import { listForms, reorderForms } from "../../src/server/app/forms";
import type { Env } from "../../src/server/env";
import { createD1, createKv, seedOwner } from "./helpers/d1";

function setup() {
  const { db, d1 } = createD1();
  const { kv } = createKv();
  const env = { DB: d1, CACHE: kv, ENVIRONMENT: "test", SECRET_KEY: "s" } as unknown as Env;
  seedOwner(db, { form: "frm_A" });
  seedOwner(db, { form: "frm_B" });
  seedOwner(db, { form: "frm_C" });
  seedOwner(db, { user: "usr_2", form: "frm_X" });
  return { db, env };
}
const ids = async (env: Env, owner = "usr_1") => (await listForms(env, owner)).map((f) => f.id);

describe("forms order", () => {
  it("lists newest first until the owner reorders", async () => {
    const { env } = setup();
    expect(await ids(env)).toEqual(["frm_C", "frm_B", "frm_A"]);
  });
  it("saves the given order and keeps it", async () => {
    const { env } = setup();
    expect(await reorderForms(env, "usr_1", ["frm_B", "frm_A", "frm_C"])).toEqual({ ordered: 3 });
    expect(await ids(env)).toEqual(["frm_B", "frm_A", "frm_C"]);
  });
  it("puts forms left out of the list after the ordered ones, newest first", async () => {
    const { db, env } = setup();
    await reorderForms(env, "usr_1", ["frm_A", "frm_C", "frm_B"]);
    seedOwner(db, { form: "frm_D" });
    expect(await ids(env)).toEqual(["frm_A", "frm_C", "frm_B", "frm_D"]);
    await reorderForms(env, "usr_1", ["frm_B"]);
    expect(await ids(env)).toEqual(["frm_B", "frm_D", "frm_C", "frm_A"]);
  });
  it("refuses another owner's form and changes nothing (404, never 403)", async () => {
    const { env } = setup();
    await reorderForms(env, "usr_1", ["frm_A", "frm_B", "frm_C"]);
    await expect(reorderForms(env, "usr_1", ["frm_X", "frm_C"])).rejects.toMatchObject({ status: 404 });
    expect(await ids(env)).toEqual(["frm_A", "frm_B", "frm_C"]);
    expect(await ids(env, "usr_2")).toEqual(["frm_X"]);
  });
  it("refuses deleted forms and duplicates", async () => {
    const { db, env } = setup();
    db.prepare(`UPDATE forms SET deleted_at = 1 WHERE id = 'frm_A'`).run();
    await expect(reorderForms(env, "usr_1", ["frm_A"])).rejects.toMatchObject({ status: 404 });
    await expect(reorderForms(env, "usr_1", ["frm_B", "frm_B"])).rejects.toMatchObject({ status: 400, field: "ids" });
    await expect(reorderForms(env, "usr_1", [])).rejects.toMatchObject({ status: 400 });
  });
  it("never touches another owner's sort order", async () => {
    const { db, env } = setup();
    db.prepare(`UPDATE forms SET sort_order = 7 WHERE id = 'frm_X'`).run();
    await reorderForms(env, "usr_1", ["frm_C"]);
    expect((db.prepare(`SELECT sort_order FROM forms WHERE id = 'frm_X'`).get() as { sort_order: number }).sort_order).toBe(7);
  });
});
