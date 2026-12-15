import type { ReproCase } from "../../src/case.js";

export function sampleCase(): ReproCase {
  return {
    schema: "reprorelay.case/v1",
    id: "cart-total-0123456789abcdef",
    createdAt: "2026-12-15T08:00:00.000Z",
    tool: { name: "reprorelay", version: "0.1.0" },
    goal: "Fix the cart total when a discount applies",
    test: {
      id: "cart-total",
      runner: "vitest",
      file: "test/cart.test.ts",
      name: "cart > applies a 10% discount to the whole cart",
    },
    expected: "A 10% discount on a 100 cart totals 90",
    requirements: { node: ">=20", runner: "vitest", runnerMajor: 5 },
    environment: { node: "v22.0.0", platform: "linux", arch: "x64", runnerVersion: "5.1.2" },
    git: null,
    fingerprints: {
      dependencies: { manifest: null, lockfile: null },
      files: [{ path: "src/cart.ts", sha256: "a".repeat(64) }],
    },
    failure: {
      status: "failed",
      signature: {
        errorName: "AssertionError",
        message: "expected 94 to be 90 // Object.is equality",
        cause: "test/cart.test.ts",
        hash: "0123456789abcdef",
      },
      excerpt: "AssertionError: expected 94 to be 90",
    },
    attempts: [{ summary: "Rounded each line before summing; total still 94" }],
  };
}
