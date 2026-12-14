import { describe, expect, it } from "vitest";
import { usageState } from "../../packages/dashboard/src/lib/usage";

describe("usageState (dashboard limit colours)", () => {
  it("is green under 70%", () => expect(usageState(3, 500)).toMatchObject({ tone: "success", label: "Within limit", pct: 1 }));
  it("is amber from 70%", () => expect(usageState(350, 500)).toMatchObject({ tone: "warning", label: "Nearing limit" }));
  it("is red from 90%", () => expect(usageState(460, 500)).toMatchObject({ tone: "danger", label: "Almost used" }));
  it("says limit reached at 100% and caps the bar", () => expect(usageState(520, 500)).toMatchObject({ tone: "danger", label: "Limit reached", pct: 100 }));
  it("handles plans with no limit", () => expect(usageState(10, null)).toMatchObject({ tone: "info", label: "No limit" }));
});
