import { describe, expect, it, vi } from "vitest";
import type { Env } from "../../src/server/env";
import { addLinkedEmail, removeLinkedEmail, resendVerification } from "../../src/server/recipients";
import { createD1, createKv, seedOwner } from "./helpers/d1";

function setup() {
  const { db, d1 } = createD1();
  const { kv } = createKv();
  // "development" makes sendEmail write to dev_outbox instead of calling the Email binding.
  const env = { DB: d1, CACHE: kv, ENVIRONMENT: "development", SECRET_KEY: "test-secret", APP_NAME: "WebfreeForm", MAIL_FROM: "n@x.test" } as unknown as Env;
  const sent = (to: string) => Number((db.prepare(`SELECT COUNT(*) AS n FROM dev_outbox WHERE to_email = ?`).get(to) as { n: number }).n);
  return { db, env, sent };
}

const ORIGIN = "https://app.example.test";

describe("verification email limits", () => {
  it("removing and re-adding an address does not reset the per-target limit", async () => {
    const { db, env, sent } = setup();
    seedOwner(db, { user: "usr_a" });
    const owner = { id: "usr_a", email: "usr_a@example.test" };
    for (let i = 0; i < 5; i++) {
      const { id } = await addLinkedEmail(env, ORIGIN, owner, "victim@target.test");
      await removeLinkedEmail(env, owner.id, id);
    }
    await expect(addLinkedEmail(env, ORIGIN, owner, "victim@target.test")).rejects.toMatchObject({ status: 429 });
    expect(sent("victim@target.test")).toBe(5);
  });

  it("one account cannot lock an address for everyone; three other accounts can", async () => {
    vi.useFakeTimers();
    try {
      const { db, env } = setup();
      for (const u of ["usr_a", "usr_b", "usr_c", "usr_d", "usr_e"]) seedOwner(db, { user: u, form: `frm_${u}` });
      const acct = (u: string) => ({ id: u, email: `${u}@example.test` });
      const { id } = await addLinkedEmail(env, ORIGIN, acct("usr_a"), "shared@target.test");
      for (let i = 0; i < 4; i++) {
        vi.advanceTimersByTime(11 * 60_000);
        await resendVerification(env, ORIGIN, acct("usr_a"), id);
      }
      // usr_a has used its own 5 sends, but usr_b can still verify the address.
      await expect(addLinkedEmail(env, ORIGIN, acct("usr_b"), "shared@target.test")).resolves.toBeTruthy();
      await addLinkedEmail(env, ORIGIN, acct("usr_c"), "shared@target.test");
      // usr_d now sees three other accounts (a, b, c) and is refused.
      await expect(addLinkedEmail(env, ORIGIN, acct("usr_d"), "shared@target.test")).rejects.toMatchObject({ status: 429 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("an account's own resends count toward the per-target limit", async () => {
    vi.useFakeTimers();
    try {
      const { db, env, sent } = setup();
      seedOwner(db, { user: "usr_a" });
      const owner = { id: "usr_a", email: "usr_a@example.test" };
      const { id } = await addLinkedEmail(env, ORIGIN, owner, "victim@target.test");
      for (let i = 0; i < 4; i++) {
        vi.advanceTimersByTime(11 * 60_000); // past the 10-minute resend gap
        await resendVerification(env, ORIGIN, owner, id);
      }
      vi.advanceTimersByTime(11 * 60_000);
      await expect(resendVerification(env, ORIGIN, owner, id)).rejects.toMatchObject({ status: 429 });
      expect(sent("victim@target.test")).toBe(5);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the daily per-account cap survives removals", async () => {
    const { db, env } = setup();
    seedOwner(db, { user: "usr_a" });
    const owner = { id: "usr_a", email: "usr_a@example.test" };
    for (let i = 0; i < 10; i++) {
      const { id } = await addLinkedEmail(env, ORIGIN, owner, `t${i}@target.test`);
      await removeLinkedEmail(env, owner.id, id);
    }
    await expect(addLinkedEmail(env, ORIGIN, owner, "t10@target.test")).rejects.toMatchObject({ status: 429 });
  });
});
