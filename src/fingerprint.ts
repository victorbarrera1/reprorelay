import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface FileFingerprint {
  path: string;
  sha256: string | null;
}

export interface DependencyFingerprint {
  manifest: FileFingerprint | null;
  lockfile: FileFingerprint | null;
}

export interface GitState {
  commit: string;
  branch: string | null;
  dirty: boolean;
}

const LOCKFILES = ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"];

function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/** Hash a file, normalising line endings so the same text on Windows and Unix matches. */
export function hashFile(file: string): string | null {
  try {
    const buf = fs.readFileSync(file);
    const isText = !buf.subarray(0, 8000).includes(0);
    return sha256(isText ? buf.toString("utf8").replace(/\r\n/g, "\n") : buf);
  } catch {
    return null;
  }
}

export function fingerprintFiles(repoRoot: string, files: string[]): FileFingerprint[] {
  const unique = [...new Set(files)].sort();
  return unique.map((p) => ({ path: p, sha256: hashFile(path.join(repoRoot, p)) }));
}

/** Hash only the dependency declarations of package.json and the lockfile, if any. */
export function fingerprintDependencies(repoRoot: string): DependencyFingerprint {
  let manifest: FileFingerprint | null = null;
  const pkgPath = path.join(repoRoot, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as Record<string, unknown>;
      const deps: Record<string, unknown> = {};
      for (const key of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies", "overrides"]) {
        const value = pkg[key];
        if (value && typeof value === "object") {
          deps[key] = Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)));
        }
      }
      manifest = { path: "package.json", sha256: sha256(JSON.stringify(deps)) };
    } catch {
      manifest = { path: "package.json", sha256: null };
    }
  }
  const lock = LOCKFILES.find((f) => fs.existsSync(path.join(repoRoot, f)));
  const lockfile = lock ? { path: lock, sha256: hashFile(path.join(repoRoot, lock)) } : null;
  return { manifest, lockfile };
}

async function git(repoRoot: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", repoRoot, ...args], {
      timeout: 10_000,
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" },
    });
    return stdout.trim();
  } catch {
    return null;
  }
}

/** Git revision of the repository, or null when it is not a Git work tree or git is unavailable. */
export async function readGitState(repoRoot: string): Promise<GitState | null> {
  const inside = await git(repoRoot, ["rev-parse", "--is-inside-work-tree"]);
  if (inside !== "true") return null;
  const commit = await git(repoRoot, ["rev-parse", "HEAD"]);
  if (!commit || !/^[0-9a-f]{7,64}$/.test(commit)) return null;
  const branchRaw = await git(repoRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const status = await git(repoRoot, ["status", "--porcelain", "--untracked-files=no", "--", "."]);
  return {
    commit,
    branch: branchRaw && branchRaw !== "HEAD" ? branchRaw : null,
    dirty: Boolean(status && status.length > 0),
  };
}

export type ChangeStatus = "unchanged" | "modified" | "missing" | "added";

export interface FileChange {
  path: string;
  status: ChangeStatus;
}

export function compareFiles(captured: FileFingerprint[], current: FileFingerprint[]): FileChange[] {
  const now = new Map(current.map((f) => [f.path, f.sha256]));
  return captured.map((f) => {
    const cur = now.get(f.path) ?? null;
    if (f.sha256 === null && cur === null) return { path: f.path, status: "unchanged" };
    if (cur === null) return { path: f.path, status: "missing" };
    if (f.sha256 === null) return { path: f.path, status: "added" };
    return { path: f.path, status: f.sha256 === cur ? "unchanged" : "modified" };
  });
}
