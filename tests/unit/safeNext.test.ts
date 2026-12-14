import { describe, expect, it } from "vitest";
import { safeNext as clientSafeNext } from "../../packages/dashboard/src/lib/utils";
import { safeNext as serverSafeNext } from "../../src/server/auth/urls";

describe.each([
  ["server", serverSafeNext],
  ["dashboard", clientSafeNext],
])("safeNext (%s)", (_name, safeNext) => {
  it("keeps same-site paths", () => {
    expect(safeNext("/forms/frm_1?tab=settings#x")).toBe("/forms/frm_1?tab=settings#x");
    expect(safeNext("/")).toBe("/");
  });
  it("rejects anything that can leave the origin", () => {
    for (const bad of [
      "//evil.example",
      "/\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "/\r/evil.example",
      "/%09/evil.example".replace("%09", "\t"),
      "https://evil.example",
      "javascript:alert(1)",
      "evil.example",
      "",
      null,
      undefined,
      "/" + "a".repeat(600),
    ]) {
      expect(safeNext(bad as string)).toBe("/");
    }
  });
});
