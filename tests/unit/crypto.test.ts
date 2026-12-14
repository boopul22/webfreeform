import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, hmacHex } from "../../src/server/crypto";
import type { Env } from "../../src/server/env";

const env = { SECRET_KEY: "test-secret-key-0123456789abcdef0123456789" } as Env;
const other = { SECRET_KEY: "another-secret-key-0123456789abcdef01234567" } as Env;

describe("encryptSecret / decryptSecret", () => {
  it("round-trips, including unicode", async () => {
    const sealed = await encryptSecret(env, "0x4AAAA-secret ✓");
    expect(sealed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await decryptSecret(env, sealed)).toBe("0x4AAAA-secret ✓");
  });
  it("uses a fresh IV each time", async () => {
    expect(await encryptSecret(env, "same")).not.toBe(await encryptSecret(env, "same"));
  });
  it("fails with the wrong key or tampered data", async () => {
    const sealed = await encryptSecret(env, "secret");
    await expect(decryptSecret(other, sealed)).rejects.toThrow();
    const tampered = sealed.slice(0, -2) + (sealed.endsWith("AA") ? "BB" : "AA");
    await expect(decryptSecret(env, tampered)).rejects.toThrow();
  });
});

describe("hmacHex", () => {
  it("is deterministic per key and 64 hex chars", async () => {
    const a = await hmacHex(env, "ip:203.0.113.9");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hmacHex(env, "ip:203.0.113.9")).toBe(a);
    expect(await hmacHex(other, "ip:203.0.113.9")).not.toBe(a);
  });
});
