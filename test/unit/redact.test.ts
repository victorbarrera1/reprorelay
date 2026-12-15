import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { clip, redact, trimStack } from "../../src/redact.js";

describe("redact", () => {
  it("replaces the repository root, home and temp paths", () => {
    const repo = path.join(os.tmpdir(), "work", "cart");
    const text = `at ${repo}/src/cart.ts:3:1\nat file://${repo}/test/x.ts\n${os.homedir()}/.npmrc\n/tmp/abc123/file.json`;
    const out = redact(text, { repoRoots: [repo] });
    expect(out).toContain("<repo>/src/cart.ts:3:1");
    expect(out).toContain("<repo>/test/x.ts");
    expect(out).not.toContain(os.homedir() + "/");
    expect(out).not.toContain("/tmp/abc123");
  });

  it("removes common secrets", () => {
    const text = [
      "token=abcdef123456",
      'password: "hunter2hunter2"',
      "Authorization: Bearer abcdefghijklmnop",
      "key AKIAABCDEFGHIJKLMNOP",
      "gh ghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "openai sk-aaaaaaaaaaaaaaaaaaaaaaaa",
      "url https://user:pass@example.test/x",
    ].join("\n");
    const out = redact(text);
    expect(out).not.toMatch(/abcdef123456|hunter2|abcdefghijklmnop|AKIAABCD|ghp_a|sk-aaaa|user:pass/);
    expect(out).toContain("<redacted");
  });

  it("strips ANSI colours, timestamps and durations but keeps assertion values", () => {
    const text = "\u001b[31mAssertionError: expected 94 to be 90\u001b[39m (12ms) at 2026-12-15T08:00:00.123Z";
    expect(redact(text)).toBe("AssertionError: expected 94 to be 90 (<duration>) at <time>");
  });

  it("clips long text", () => {
    const out = clip("x".repeat(100), 40);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out).toContain("[truncated]");
  });
});

describe("redact on path boundaries", () => {
  it("does not replace a folder that only starts with the same name", () => {
    const repo = path.resolve("/work/cart");
    const out = redact(`${repo}-old/x and ${repo}/y`, { repoRoots: [repo] });
    expect(out).toContain("cart-old/x");
    expect(out).toContain("<repo>/y");
    expect(out).not.toContain("<repo>-old");
  });
});

describe("redact on Windows-style paths", () => {
  it("hides a user folder written with forward slashes", () => {
    expect(redact("at C:/Users/runneradmin/app/src/cart.ts:3:9")).toBe("at ~/app/src/cart.ts:3:9");
  });
});

describe("trimStack", () => {
  it("drops dependency and Node frames and says how many were omitted", () => {
    const raw = [
      "AssertionError: expected 94 to be 90",
      "    at <repo>/test/cart.test.ts:15:43",
      "    at file://~/app/node_modules/vitest/dist/chunks/run.js:1:2",
      "    at new Promise (<anonymous>)",
      "    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)",
    ].join("\n");
    expect(trimStack(raw)).toBe(
      [
        "AssertionError: expected 94 to be 90",
        "    at <repo>/test/cart.test.ts:15:43",
        "    … 3 frame(s) from dependencies omitted",
      ].join("\n"),
    );
  });

  it("leaves text without stack frames unchanged", () => {
    expect(trimStack("TypeError: boom\nmore detail")).toBe("TypeError: boom\nmore detail");
  });
});
