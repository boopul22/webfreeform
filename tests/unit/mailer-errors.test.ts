import { describe, expect, it } from "vitest";
import { isPermanentForRecipient } from "../../src/server/mailer";

describe("isPermanentForRecipient", () => {
  it("marks only a suppressed recipient as permanent", () => {
    expect(isPermanentForRecipient("E_RECIPIENT_SUPPRESSED")).toBe(true);
  });

  it("never blames the recipient for our account, setup or capacity problems", () => {
    for (const code of [
      "E_SENDER_NOT_VERIFIED",
      "E_SENDER_DOMAIN_NOT_AVAILABLE",
      "E_RECIPIENT_NOT_ALLOWED",
      "E_RECIPIENT_PLAN_RESTRICTED",
      "E_ACCOUNT_SUSPENDED",
      "E_RATE_LIMIT_EXCEEDED",
      "E_DAILY_LIMIT_EXCEEDED",
      "E_INTERNAL_SERVER_ERROR",
      "E_DELIVERY_FAILED",
      undefined,
    ]) {
      expect(isPermanentForRecipient(code)).toBe(false);
    }
  });
});
