import { defineConfig } from "vitest/config";

// Unit tests only: pure modules under src/server, run in Node (WebCrypto, fetch and AbortSignal are global).
// Integration tests against the Worker runtime are a later step (see docs/plan/02-implementation-plan.md §4 S3).
export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    restoreMocks: true,
  },
});
