import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createForm, duplicateForm, firstFreeName, formNameKey, updateFormSettings } from "../../src/server/app/forms";
import type { Env } from "../../src/server/env";
import { createD1, createKv, seedOwner } from "./helpers/d1";

function setup() {
  const { db, d1 } = createD1();
  const { kv } = createKv();
  const env = { DB: d1, CACHE: kv, ENVIRONMENT: "test", SECRET_KEY: "test-secret", APP_NAME: "WebfreeForm" } as unknown as Env;
  const { user, form } = seedOwner(db);
  db.prepare(`INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES ('adr_1', ?, 'a@example.test', 1, 0)`).run(user);
  const owner = { id: user, plan: "pro" };
  const make = (name?: string) => createForm(env, owner, { name, recipientIds: ["adr_1"] });
  const nameOf = (id: string) => (db.prepare(`SELECT name FROM forms WHERE id = ?`).get(id) as { name: string }).name;
  return { db, env, owner, form, make, nameOf };
}

describe("form names are unique per account", () => {
  it("compares without case, extra spaces or Unicode width", () => {
    expect(formNameKey("  Contact   Form ")).toBe("contact form");
    expect(formNameKey("ＣＯＮＴＡＣＴ")).toBe("contact");
  });

  it("refuses a second form with the same name and says which field", async () => {
    const { make } = setup();
    await make("Contact");
    await expect(make("contact ")).rejects.toMatchObject({ status: 409, field: "name", message: expect.stringContaining('"contact"') });
    await expect(make("Contact  us")).resolves.toBeTruthy();
  });

  it("numbers untitled forms instead of failing", async () => {
    const { make, nameOf } = setup();
    const a = await make();
    const b = await make();
    expect([nameOf(a.id), nameOf(b.id)]).toEqual(["Untitled form", "Untitled form 2"]);
  });

  it("checks renames but lets a form change the case of its own name", async () => {
    const { env, owner, form, make, nameOf } = setup();
    await make("Newsletter");
    await expect(updateFormSettings(env, owner, form, { name: "NEWSLETTER" })).rejects.toMatchObject({ status: 409, field: "name" });
    await updateFormSettings(env, owner, form, { name: "f" });
    expect(nameOf(form)).toBe("f");
  });

  it("a deleted form frees its name", async () => {
    const { db, make } = setup();
    const a = await make("Old");
    db.prepare(`UPDATE forms SET deleted_at = 1 WHERE id = ?`).run(a.id);
    await expect(make("Old")).resolves.toBeTruthy();
  });

  it("other accounts may use the same name", async () => {
    const { db, env, make } = setup();
    await make("Contact");
    seedOwner(db, { user: "usr_2", form: "frm_2" });
    db.prepare(`INSERT INTO recipient_addresses (id, owner_id, email, verified_at, created_at) VALUES ('adr_2', 'usr_2', 'b@example.test', 1, 0)`).run();
    await expect(createForm(env, { id: "usr_2", plan: "pro" }, { name: "Contact", recipientIds: ["adr_2"] })).resolves.toBeTruthy();
  });

  it("duplicates get (copy), then (copy 2)", async () => {
    const { env, owner, form, nameOf } = setup();
    const a = await duplicateForm(env, owner, form);
    const b = await duplicateForm(env, owner, form);
    expect([nameOf(a.id), nameOf(b.id)]).toEqual(["F (copy)", "F (copy 2)"]);
  });

  it("the database index catches a race the check missed", () => {
    const { db, form } = setup();
    expect(() =>
      db.prepare(`INSERT INTO forms (id, owner_id, access_key, name, created_at, updated_at) VALUES ('frm_r', 'usr_1', 'k', 'f', 0, 0)`).run(),
    ).toThrow(/UNIQUE constraint failed.*idx_forms_owner_name/);
    expect(form).toBe("frm_1");
  });

  it("long names stay within 120 characters when numbered", () => {
    const base = "x".repeat(120);
    const name = firstFreeName(base, new Set([formNameKey(base)]));
    expect(name).toHaveLength(120);
    expect(name.endsWith(" 2")).toBe(true);
  });
});

describe("migration 0021 renames existing duplicates", () => {
  it("keeps the oldest name, numbers the rest, and still works when a numbered name is taken", () => {
    const { db } = createD1();
    db.exec(`DROP INDEX idx_forms_owner_name`);
    seedOwner(db);
    const add = (id: string, name: string, at: number, deleted: number | null = null) =>
      db.prepare(`INSERT INTO forms (id, owner_id, access_key, name, created_at, updated_at, deleted_at) VALUES (?, 'usr_1', ?, ?, ?, ?, ?)`).run(id, id, name, at, at, deleted);
    add("frm_a", "Test", 1);
    add("frm_b", "test", 2);
    add("frm_c", "TEST", 3);
    add("frm_d", "Test (2)", 4);
    add("frm_e", "Test", 5, 9); // deleted: left alone
    db.exec(readFileSync(join(import.meta.dirname, "../../migrations/0021_unique_form_names.sql"), "utf8"));
    const names = Object.fromEntries((db.prepare(`SELECT id, name FROM forms WHERE id LIKE 'frm_%'`).all() as { id: string; name: string }[]).map((r) => [r.id, r.name]));
    expect(names.frm_a).toBe("Test");
    expect(names.frm_b).toBe("test (2)");
    expect(names.frm_d).toBe("Test (2) (frm_d)"); // its name was taken by the renamed copy, so it gets the id suffix
    expect(names.frm_c).toBe("TEST (3)");
    expect(names.frm_e).toBe("Test");
    const live = Object.entries(names).filter(([id]) => id !== "frm_e").map(([, n]) => n.toLowerCase());
    expect(new Set(live).size).toBe(live.length);
  });
});
