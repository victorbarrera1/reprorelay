import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface RunnerInfo {
  name: "vitest";
  entry: string;
  version: string;
}

export interface RunRequest {
  repoRoot: string;
  /** Test file relative to the repository root (from the trusted config). */
  file: string;
  /** Full test name: describe titles and test title joined by " > ". */
  name: string;
  timeoutMs: number;
}

export type RunStatus = "passed" | "failed" | "missing" | "skipped" | "error";

export interface RunOutcome {
  status: RunStatus;
  /** Raw failure text (message + stack) when status is failed. */
  failure?: string;
  /** Diagnostic text when status is error/missing. */
  diagnostic?: string;
  durationMs: number;
  exitCode: number | null;
  timedOut: boolean;
}

/**
 * Find the vitest installed for the repository by walking up from its root.
 * Only the repository's own node_modules are used; nothing is downloaded.
 */
export function resolveVitest(repoRoot: string): RunnerInfo | null {
  let dir = path.resolve(repoRoot);
  for (;;) {
    const pkgFile = path.join(dir, "node_modules", "vitest", "package.json");
    if (fs.existsSync(pkgFile)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as { version?: string; bin?: string | Record<string, string> };
        const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.vitest ?? "vitest.mjs";
        const entry = path.join(path.dirname(pkgFile), bin);
        if (pkg.version && fs.existsSync(entry)) return { name: "vitest", entry, version: pkg.version };
      } catch {
        // fall through and keep walking
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A small, explicit environment for the child so the caller's settings cannot leak in. */
export function cleanEnv(): NodeJS.ProcessEnv {
  const keep = ["PATH", "Path", "HOME", "USERPROFILE", "SystemRoot", "SYSTEMROOT", "TMPDIR", "TEMP", "TMP", "LANG", "APPDATA", "LOCALAPPDATA"];
  const env: NodeJS.ProcessEnv = {};
  for (const key of keep) if (process.env[key] !== undefined) env[key] = process.env[key];
  env.NO_COLOR = "1";
  env.FORCE_COLOR = "0";
  env.CI = "1";
  env.TZ = "UTC";
  return env;
}

interface JsonAssertion {
  fullName?: string;
  title?: string;
  ancestorTitles?: string[];
  status?: string;
  failureMessages?: string[];
}
interface JsonReport {
  testResults?: Array<{ name?: string; message?: string; status?: string; assertionResults?: JsonAssertion[] }>;
}

export const NAME_SEPARATOR = " > ";

export function splitTestName(name: string): string[] {
  return name.split(NAME_SEPARATOR).map((p) => p.trim()).filter(Boolean);
}

function matchesName(a: JsonAssertion, parts: string[]): boolean {
  if (a.title !== undefined && a.ancestorTitles !== undefined) {
    const actual = [...a.ancestorTitles, a.title];
    return actual.length === parts.length && actual.every((t, i) => t === parts[i]);
  }
  return a.fullName === parts.join(" ");
}

/** Pattern that matches the full name whether the runner joins titles with " > " or " ". */
export function namePattern(name: string): string {
  return `^${splitTestName(name).map(escapeRegExp).join("(?: > | )")}$`;
}

/**
 * Run exactly one allowlisted test in a new Node.js process. Arguments are built here from
 * trusted configuration; no shell is involved.
 */
export async function runVitestTest(runner: RunnerInfo, req: RunRequest): Promise<RunOutcome> {
  const started = Date.now();
  const testFile = path.join(req.repoRoot, req.file);
  if (!fs.existsSync(testFile)) {
    return { status: "missing", diagnostic: `Test file ${req.file} does not exist.`, durationMs: 0, exitCode: null, timedOut: false };
  }
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "reprorelay-run-"));
  const reportFile = path.join(workDir, "report.json");
  const args = [
    runner.entry,
    "run",
    req.file,
    "--root",
    req.repoRoot,
    "--testNamePattern",
    namePattern(req.name),
    "--reporter=json",
    `--outputFile=${reportFile}`,
    "--watch=false",
  ];

  try {
    const { exitCode, timedOut, output } = await new Promise<{ exitCode: number | null; timedOut: boolean; output: string }>(
      (resolve, reject) => {
        const child = spawn(process.execPath, args, {
          cwd: req.repoRoot,
          env: cleanEnv(),
          shell: false,
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        });
        let output = "";
        const collect = (chunk: Buffer) => {
          if (output.length < 64_000) output += chunk.toString("utf8");
        };
        child.stdout.on("data", collect);
        child.stderr.on("data", collect);
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, req.timeoutMs);
        child.on("error", (err) => {
          clearTimeout(timer);
          reject(err);
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          resolve({ exitCode: code, timedOut, output });
        });
      },
    );
    const durationMs = Date.now() - started;
    if (timedOut) {
      return { status: "error", diagnostic: `Timed out after ${req.timeoutMs} ms.`, durationMs, exitCode, timedOut };
    }
    if (!fs.existsSync(reportFile)) {
      return { status: "error", diagnostic: output || "The runner produced no report.", durationMs, exitCode, timedOut };
    }
    const report = JSON.parse(fs.readFileSync(reportFile, "utf8")) as JsonReport;
    const assertions = (report.testResults ?? []).flatMap((r) => r.assertionResults ?? []);
    const parts = splitTestName(req.name);
    const match = assertions.find((a) => matchesName(a, parts));
    if (!match) {
      const suiteError = (report.testResults ?? []).find((r) => r.status === "failed" && r.message)?.message;
      if (suiteError) return { status: "error", diagnostic: suiteError, durationMs, exitCode, timedOut };
      return {
        status: "missing",
        diagnostic: `No test named "${req.name}" in ${req.file}.`,
        durationMs,
        exitCode,
        timedOut,
      };
    }
    if (match.status === "passed") return { status: "passed", durationMs, exitCode, timedOut };
    if (match.status === "failed") {
      return { status: "failed", failure: match.failureMessages?.[0] ?? "Unknown failure", durationMs, exitCode, timedOut };
    }
    return { status: "skipped", diagnostic: `Test status is ${match.status ?? "unknown"}.`, durationMs, exitCode, timedOut };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
