// Shared helpers for the demo and the MCP smoke test. Only local, synthetic data is used.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const cartExample = path.join(projectRoot, "examples", "cart");
export const fixedCart = path.join(cartExample, "fixes", "cart.ts");

/** Create a temporary workspace that is removed by the returned cleanup function. */
export function workspace(label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `reprorelay-${label}-`));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** Copy the cart example into `<parent>/<name>` and link this project's node_modules into it. */
export function cartCopy(parent, name) {
  const repo = path.join(parent, name);
  fs.cpSync(cartExample, repo, { recursive: true, filter: (src) => !src.includes(`${path.sep}node_modules`) });
  fs.symlinkSync(path.join(projectRoot, "node_modules"), path.join(repo, "node_modules"), "junction");
  return repo;
}

export function applyFix(repo) {
  fs.copyFileSync(fixedCart, path.join(repo, "src", "cart.ts"));
}
