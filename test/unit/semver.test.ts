import { describe, expect, it } from "vitest";
import { isValidRange, majorOf, satisfies } from "../../src/semver.js";

describe("semver", () => {
  it.each([
    ["v22.4.0", ">=20", true],
    ["v18.19.0", ">=20", false],
    ["22.4.0", "^22.1", true],
    ["23.0.0", "^22.1", false],
    ["22.4.0", "22.x", true],
    ["22.4.0", ">=20 <22", false],
    ["21.9.9", ">=20 <22", true],
    ["22.4.0", "~22.4", true],
    ["22.5.0", "~22.4", false],
    ["22.4.0", "*", true],
  ])("%s satisfies %s -> %s", (version, range, expected) => {
    expect(satisfies(version, range)).toBe(expected);
  });

  it("rejects malformed ranges", () => {
    expect(isValidRange("rm -rf /")).toBe(false);
    expect(isValidRange(">=20")).toBe(true);
    expect(satisfies("22.0.0", "$(curl x)")).toBe(false);
  });

  it("extracts the major version", () => {
    expect(majorOf("v22.4.0")).toBe(22);
    expect(majorOf("nope")).toBeNull();
  });
});
