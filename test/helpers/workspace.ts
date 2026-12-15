import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const cartExample = path.join(projectRoot, "examples", "cart");
export const variants = path.join(projectRoot, "test", "fixtures", "cart-variants");

const created: string[] = [];

/** Copy the cart example into a fresh temporary "session" that shares this project's node_modules. */
export function cartSession(label = "session"): string {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `rr-${label}-`));
  created.push(base);
  const repo = path.join(base, "cart");
  fs.cpSync(cartExample, repo, { recursive: true, filter: (src) => !src.includes(`${path.sep}node_modules`) });
  fs.symlinkSync(path.join(projectRoot, "node_modules"), path.join(repo, "node_modules"), "junction");
  return repo;
}

export function useCartSource(repo: string, source: string): void {
  fs.copyFileSync(source, path.join(repo, "src", "cart.ts"));
}

export function tempDir(label = "tmp"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `rr-${label}-`));
  created.push(dir);
  return dir;
}

export function cleanupSessions(): void {
  for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
}
