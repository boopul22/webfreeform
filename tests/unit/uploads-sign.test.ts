import { describe, expect, it } from "vitest";
import { hashToken, MAX_DOWNLOAD_TTL_MS, newUploadToken, signDownload, UPLOAD_TOKEN_RE, verifyDownload } from "../../src/server/uploads/sign";

const env = { SECRET_KEY: "test-secret" };
const FORM = "frm_01JABCDEFGHJKMNPQRSTVWXYZ0";
const UPL = "upl_01JABCDEFGHJKMNPQRSTVWXYZ0";

describe("upload tokens", () => {
  it("are 32 random bytes in base64url and hash to hex", async () => {
    const a = newUploadToken();
    expect(a).toMatch(UPLOAD_TOKEN_RE);
    expect(a).not.toBe(newUploadToken());
    expect(await hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("download tokens", () => {
  const now = Date.UTC(2026, 11, 13);

  it("round-trip", async () => {
    const t = await signDownload(env, FORM, UPL, "mail", now);
    expect(await verifyDownload(env, t, now + 1000)).toMatchObject({ formId: FORM, uploadId: UPL, purpose: "mail" });
  });

  it("expire: app links after 5 minutes, mail links after 7 days", async () => {
    const app = await signDownload(env, FORM, UPL, "app", now);
    expect(await verifyDownload(env, app, now + 4 * 60_000)).not.toBeNull();
    expect(await verifyDownload(env, app, now + 6 * 60_000)).toBeNull();
    const mail = await signDownload(env, FORM, UPL, "mail", now);
    expect(await verifyDownload(env, mail, now + 6 * 86_400_000)).not.toBeNull();
    expect(await verifyDownload(env, mail, now + 8 * 86_400_000)).toBeNull();
  });

  it("never sign past 7 days", async () => {
    const t = await signDownload(env, FORM, UPL, "mail", now, 365 * 86_400_000);
    const exp = parseInt(t.split(".")[2]!, 36) * 1000;
    expect(exp - now).toBeLessThanOrEqual(MAX_DOWNLOAD_TTL_MS);
  });

  it("reject tampering, other secrets and junk", async () => {
    const t = await signDownload(env, FORM, UPL, "app", now);
    const [f, u, e, p, s] = t.split(".");
    const other = "upl_01JABCDEFGHJKMNPQRSTVWXYZ1";
    expect(await verifyDownload(env, [f, other, e, p, s].join("."), now)).toBeNull();
    expect(await verifyDownload(env, [f, u, e, "mail", s].join("."), now)).toBeNull();
    expect(await verifyDownload(env, [f, u, (parseInt(e!, 36) + 100).toString(36), p, s].join("."), now)).toBeNull();
    expect(await verifyDownload({ SECRET_KEY: "other" }, t, now)).toBeNull();
    for (const junk of [null, 1, "", "a.b.c.d.e", `${t}.x`, "x".repeat(500)]) expect(await verifyDownload(env, junk, now)).toBeNull();
  });

  it("refuse a token that claims to live longer than 7 days", async () => {
    const t = await signDownload(env, FORM, UPL, "mail", now + 30 * 86_400_000);
    expect(await verifyDownload(env, t, now)).toBeNull();
  });
});
