import { describe, expect, it } from "vitest";
import { autoresponderTextProblem } from "../../src/server/app/validation";

describe("autoresponder text", () => {
  it("refuses {field:x} tokens: submission values never go into mail to an unverified address", () => {
    expect(autoresponderTextProblem("Thanks {field:name}")).toMatch(/can't be added/);
    expect(autoresponderTextProblem("Thanks, we got your message")).toBeNull();
  });
});
