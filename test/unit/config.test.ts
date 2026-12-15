import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getAllowedTest, loadConfig } from "../../src/config.js";
import { ReproRelayError } from "../../src/errors.js";

const dirs: string[] = [];
function repoWith(config: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rr-config-"));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, "reprorelay.config.json"), typeof config === "string" ? config : JSON.stringify(config));
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const valid = {
  schema: "reprorelay.config/v1",
  tests: {
    "cart-total": { runner: "vitest", file: "test/cart.test.ts", name: "cart total", requirements: { node: ">=20" } },
  },
};

describe("loadConfig", () => {
  it("loads the allowlist", () => {
    const loaded = loadConfig(repoWith(valid));
    expect(getAllowedTest(loaded, "cart-total")?.file).toBe("test/cart.test.ts");
    expect(getAllowedTest(loaded, "constructor")).toBeUndefined();
  });

  it("reports a missing config", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rr-config-"));
    dirs.push(dir);
    expect(() => loadConfig(dir)).toThrowError(/No reprorelay.config.json/);
  });

  it("rejects unknown runners, unknown fields and escaping paths", () => {
    const bad = {
      schema: "reprorelay.config/v1",
      tests: { x: { runner: "bash", file: "../x.sh", name: "x", command: "rm -rf /" } },
    };
    try {
      loadConfig(repoWith(bad));
      throw new Error("expected failure");
    } catch (err) {
      expect(err).toBeInstanceOf(ReproRelayError);
      const details = (err as ReproRelayError).details.join("\n");
      expect(details).toContain("runner");
      expect(details).toContain("file");
    }
  });

  it("reports malformed JSON", () => {
    expect(() => loadConfig(repoWith("{"))).toThrowError(/Cannot parse/);
  });
});
