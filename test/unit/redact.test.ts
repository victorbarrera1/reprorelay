import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { clip, redact } from "../../src/redact.js";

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
