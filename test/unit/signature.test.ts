import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { diffSignatures, extractSignature } from "../../src/signature.js";

const repo = path.resolve("/work/cart");

describe("extractSignature", () => {
  it("normalises an assertion failure and ignores line numbers", () => {
    const a = extractSignature(
      `AssertionError: expected 94 to be 90 // Object.is equality\n    at ${repo}/test/cart.test.ts:15:43\n    at file:///x/node_modules/vitest/run.js:1:1`,
      [repo],
    );
    const b = extractSignature(
      `AssertionError: expected 94 to be 90 // Object.is equality\n    at ${repo}/test/cart.test.ts:99:1`,
      [repo],
    );
    expect(a.errorName).toBe("AssertionError");
    expect(a.message).toBe("expected 94 to be 90 // Object.is equality");
    expect(a.cause).toBe("test/cart.test.ts");
    expect(a.hash).toBe(b.hash);
  });

  it("records the function and file where a thrown error starts", () => {
    const sig = extractSignature(
      `TypeError: Cannot read properties of undefined (reading 'percent')\n    at total (file://${repo}/src/cart.ts:25:30)\n    at ${repo}/test/cart.test.ts:15:12`,
      [repo],
    );
    expect(sig.errorName).toBe("TypeError");
    expect(sig.cause).toBe("src/cart.ts#total");
  });

  it("reports which fields changed", () => {
    const a = extractSignature("AssertionError: expected 94 to be 90", [repo]);
    const b = extractSignature("AssertionError: expected 96 to be 90", [repo]);
    expect(a.hash).not.toBe(b.hash);
    expect(diffSignatures(a, b)).toEqual([
      { field: "message", captured: "expected 94 to be 90", current: "expected 96 to be 90" },
    ]);
  });

  it("does not leak absolute paths that appear inside the message", () => {
    const sig = extractSignature(`Error: ENOENT: no such file '${repo}/data/prices.json'`, [repo]);
    expect(sig.message).toContain("<repo>/data/prices.json");
    expect(sig.errorName).toBe("Error");
  });

  it("finds the cause when the runner prints the real path of a linked repository", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "rr-sig-"));
    const real = path.join(base, "real");
    const link = path.join(base, "link");
    fs.mkdirSync(path.join(real, "src"), { recursive: true });
    fs.writeFileSync(path.join(real, "src", "cart.ts"), "");
    fs.symlinkSync(real, link, "junction");
    try {
      const sig = extractSignature(
        `TypeError: boom\n    at total (${path.join(fs.realpathSync.native(real), "src", "cart.ts")}:3:9)`,
        [link],
      );
      expect(sig.cause).toBe("src/cart.ts#total");
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
