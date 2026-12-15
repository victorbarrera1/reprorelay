import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseCaseText, type ReproCase } from "../../src/case.js";
import { capture, replay } from "../../src/engine.js";
import { cartSession, cleanupSessions, useCartSource, variants, cartExample } from "../helpers/workspace.js";

let handoff: ReproCase;
let sessionA: string;

beforeAll(async () => {
  sessionA = cartSession("a");
  const result = await capture({
    repo: sessionA,
    test: "cart-total",
    attempts: ["Rounded each line before summing; total still 94", `Checked ${sessionA}/src/cart.ts token=abc123secret`],
  });
  expect(result.status).toBe("captured");
  // Round-trip through JSON text exactly like a file handed to another session.
  handoff = parseCaseText(JSON.stringify(result.case));
});

afterAll(() => cleanupSessions());

describe("capture", () => {
  it("records goal, test, expected result, fingerprints, signature and attempts", () => {
    expect(handoff.goal).toBe("Make the cart total apply the discount to every line");
    expect(handoff.test).toEqual({
      id: "cart-total",
      runner: "vitest",
      file: "test/cart.test.ts",
      name: "cart > applies a 10% discount to the whole cart",
    });
    expect(handoff.failure.signature.errorName).toBe("AssertionError");
    expect(handoff.failure.signature.message).toContain("expected 94 to be 90");
    expect(handoff.fingerprints.files.map((f) => f.path)).toEqual(["src/cart.ts", "test/cart.test.ts"]);
    expect(handoff.fingerprints.dependencies.manifest?.path).toBe("package.json");
    expect(handoff.attempts).toHaveLength(2);
  });

  it("does not leak personal paths or secrets", () => {
    const text = JSON.stringify(handoff);
    expect(text).not.toContain(sessionA);
    expect(text).not.toContain(os.tmpdir() + path.sep);
    expect(text).not.toContain("abc123secret");
    expect(text).toContain("<repo>/src/cart.ts");
  });

  it("refuses to capture a passing test and unknown ids", async () => {
    const passing = await capture({ repo: sessionA, test: "cart-subtotal" });
    expect(passing.status).toBe("not-failing");
    await expect(capture({ repo: sessionA, test: "rm-rf" })).rejects.toThrow(/not listed/);
  });
});

describe("replay in a second session", () => {
  it("reproduces the same failure without any conversation history", async () => {
    const sessionB = cartSession("b");
    const result = await replay({ repo: sessionB, caseData: handoff });
    expect(result.verdict).toBe("reproduced");
    expect(result.differences).toEqual([]);
    expect(result.environment?.files.every((f) => f.status === "unchanged")).toBe(true);
  });

  it("reports that the test now passes after the fix, with the file change listed separately", async () => {
    const repo = cartSession("fixed");
    useCartSource(repo, path.join(cartExample, "fixes", "cart.ts"));
    const result = await replay({ repo, caseData: handoff });
    expect(result.verdict).toBe("fixed");
    expect(result.environment?.files).toContainEqual({ path: "src/cart.ts", status: "modified" });
  });

  it("marks a different failure when the stable message changes", async () => {
    const repo = cartSession("message");
    useCartSource(repo, path.join(variants, "wrong-line.ts"));
    const result = await replay({ repo, caseData: handoff });
    expect(result.verdict).toBe("different-failure");
    expect(result.differences.map((d) => d.field)).toEqual(["message"]);
    expect(result.signature.current?.message).toContain("expected 96 to be 90");
  });

  it("marks a different failure when the cause changes", async () => {
    const repo = cartSession("cause");
    useCartSource(repo, path.join(variants, "throws.ts"));
    const result = await replay({ repo, caseData: handoff });
    expect(result.verdict).toBe("different-failure");
    expect(result.signature.current?.errorName).toBe("TypeError");
    expect(result.signature.current?.cause).toBe("src/cart.ts#total");
  });

  it("is inconclusive when the test was deleted", async () => {
    const repo = cartSession("deleted");
    const testFile = path.join(repo, "test", "cart.test.ts");
    fs.writeFileSync(testFile, fs.readFileSync(testFile, "utf8").replace(/\r?\n  it\("applies[\s\S]*?\r?\n  }\);\r?\n/, "\n"));
    expect(fs.readFileSync(testFile, "utf8")).not.toContain("applies a 10% discount");
    const result = await replay({ repo, caseData: handoff });
    expect(result.verdict).toBe("inconclusive");
    expect(result.reason).toMatch(/no longer exists/);
  });

  it("is inconclusive when the id left the allowlist", async () => {
    const repo = cartSession("unlisted");
    const cfgFile = path.join(repo, "reprorelay.config.json");
    const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    delete cfg.tests["cart-total"];
    fs.writeFileSync(cfgFile, JSON.stringify(cfg));
    const result = await replay({ repo, caseData: handoff });
    expect(result.verdict).toBe("inconclusive");
    expect(result.reason).toMatch(/not in this repository's allowlist/);
  });

  it("explains an incompatible requirement instead of running", async () => {
    const repo = cartSession("requirement");
    const cfgFile = path.join(repo, "reprorelay.config.json");
    const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    cfg.tests["cart-total"].requirements.node = ">=99";
    fs.writeFileSync(cfgFile, JSON.stringify(cfg));
    const result = await replay({ repo, caseData: handoff });
    expect(result.verdict).toBe("incompatible");
    expect(result.explanation.join(" ")).toMatch(/now requires Node.js >=99/);
    expect(result.signature.current).toBeNull();
  });

  it("explains when this machine does not meet the case requirement", async () => {
    const repo = cartSession("node");
    const strict = { ...handoff, requirements: { ...handoff.requirements, node: ">=99" } };
    const result = await replay({ repo, caseData: strict });
    expect(result.verdict).toBe("incompatible");
    expect(result.explanation.join(" ")).toMatch(/requires Node.js >=99/);
  });

  it("uses the local allowlist, not the case, to choose what runs", async () => {
    const repo = cartSession("definition");
    const tampered: ReproCase = { ...handoff, test: { ...handoff.test, file: "test/other.test.ts", name: "something else" } };
    const result = await replay({ repo, caseData: tampered });
    expect(result.verdict).toBe("reproduced");
    expect(result.test.file).toBe("test/cart.test.ts");
    expect(result.environment?.definition.map((d) => d.field)).toEqual(["file", "name"]);
  });
});
