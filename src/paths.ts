import path from "node:path";
import { ReproRelayError } from "./errors.js";

/** True for a relative, forward-slash path that stays inside its base directory. */
export function isSafeRelativePath(p: string): boolean {
  if (p.length === 0 || p.length > 300) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\\:*?"<>|`$]/.test(p)) return false;
  if (p.startsWith("/") || p.startsWith("~")) return false;
  return p.split("/").every((seg) => seg !== ".." && seg !== "");
}

/** Resolve `target` against `root` and refuse anything that escapes `root`. */
export function resolveInside(root: string, target: string, label = "path"): string {
  const base = path.resolve(root);
  const resolved = path.resolve(base, target);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new ReproRelayError("PATH_OUTSIDE_ROOT", `${label} must stay inside ${base}: ${target}`);
  }
  return resolved;
}

export function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}
