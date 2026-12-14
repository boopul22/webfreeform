import { describe, expect, it } from "vitest";
import { checkEmailRateLimit, ipBucket } from "../../src/server/auth/auth";
import type { Env } from "../../src/server/env";
import { createD1 } from "./helpers/d1";

const setup = () => ({ DB: createD1().d1 }) as unknown as Env;

describe("sign-in link limits", () => {
  it("one IP cannot lock a victim out of email sign-in", async () => {
    const env = setup();
    for (let i = 0; i < 3; i++) await checkEmailRateLimit(env, "victim@x.test", "203.0.113.9");
    await expect(checkEmailRateLimit(env, "victim@x.test", "203.0.113.9")).rejects.toMatchObject({ statusCode: 429 });
    // The victim, from their own IP, can still get a link.
    await expect(checkEmailRateLimit(env, "victim@x.test", "198.51.100.7")).resolves.toBeUndefined();
  });

  it("groups IPv6 addresses by /64", async () => {
    expect(ipBucket("203.0.113.9")).toBe("203.0.113.9");
    expect(ipBucket("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:0db8:0001:0002:ffff:ffff:ffff:ffff")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipBucket("::1")).toBe("0:0:0:0::/64");
    const env = setup();
    for (let i = 0; i < 3; i++) await checkEmailRateLimit(env, "v6@x.test", `2001:db8:1:2::${i + 1}`);
    await expect(checkEmailRateLimit(env, "v6@x.test", "2001:db8:1:2::99")).rejects.toMatchObject({ statusCode: 429 });
  });

  it("still caps the links one address receives per hour across IPs", async () => {
    const env = setup();
    for (let i = 0; i < 10; i++) await checkEmailRateLimit(env, "Victim@X.test", `203.0.113.${i}`);
    await expect(checkEmailRateLimit(env, "victim@x.test", "203.0.113.200")).rejects.toMatchObject({ statusCode: 429 });
  });
});
