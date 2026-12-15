import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CaseSchema, type ReproCase } from "./case.js";
import { getAllowedTest, loadConfig, type LoadedConfig, type TestEntry } from "./config.js";
import { ExitCode, ReproRelayError, type ExitCodeValue } from "./errors.js";
import {
  compareFiles,
  fingerprintDependencies,
  fingerprintFiles,
  readGitState,
  type FileChange,
  type GitState,
} from "./fingerprint.js";
import { clip, redact, trimStack } from "./redact.js";
import { resolveVitest, runVitestTest, type RunOutcome, type RunnerInfo } from "./runner/vitest.js";
import { majorOf, satisfies } from "./semver.js";
import { diffSignatures, extractSignature, type FailureSignature, type SignatureDifference } from "./signature.js";
import { CASE_SCHEMA, RESULT_SCHEMA, TOOL_NAME, TOOL_VERSION } from "./version.js";

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_NODE_RANGE = ">=20";

function repoRootsOf(root: string): string[] {
  const roots = [path.resolve(root)];
  // realpathSync.native also expands Windows 8.3 short names (C:\\Users\\RUNNER~1), which
  // test runners print in their long form.
  for (const resolve of [fs.realpathSync, fs.realpathSync.native]) {
    try {
      const real = resolve(root);
      if (!roots.includes(real)) roots.push(real);
    } catch {
      // keep the paths found so far
    }
  }
  return roots;
}

function runtimeEnvironment(runner: RunnerInfo) {
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    runnerVersion: runner.version,
  };
}

function trackedFiles(entry: TestEntry): string[] {
  return [entry.file, ...(entry.relevantFiles ?? [])];
}

// ---------------------------------------------------------------- capture

export interface CaptureOptions {
  repo: string;
  test: string;
  config?: string;
  goal?: string;
  attempts?: string[];
  timeoutMs?: number;
  /** Clock override for reproducible output in tests. */
  now?: Date;
}

export type CaptureStatus = "captured" | "not-failing" | "inconclusive";

export interface CaptureResult {
  schema: typeof RESULT_SCHEMA;
  command: "capture";
  status: CaptureStatus;
  reason: string;
  test: { id: string; file: string; name: string };
  case: ReproCase | null;
  durationMs: number;
}

export async function capture(options: CaptureOptions): Promise<CaptureResult> {
  const loaded = loadConfig(options.repo, options.config);
  const entry = getAllowedTest(loaded, options.test);
  if (!entry) {
    const known = Object.keys(loaded.config.tests);
    throw new ReproRelayError(
      "TEST_NOT_ALLOWED",
      `Test id "${options.test}" is not listed in ${path.basename(loaded.configPath)}.`,
      known.length ? [`Allowed test ids: ${known.join(", ")}`] : ["The allowlist is empty."],
    );
  }
  const runner = resolveVitest(loaded.repoRoot);
  const testInfo = { id: options.test, file: entry.file, name: entry.name };
  if (!runner) {
    return {
      schema: RESULT_SCHEMA,
      command: "capture",
      status: "inconclusive",
      reason: "Vitest is not installed for this repository. Run `npm ci` first.",
      test: testInfo,
      case: null,
      durationMs: 0,
    };
  }

  const outcome = await runVitestTest(runner, {
    repoRoot: loaded.repoRoot,
    file: entry.file,
    name: entry.name,
    timeoutMs: entry.timeoutMs ?? options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  const roots = repoRootsOf(loaded.repoRoot);

  if (outcome.status === "passed") {
    return {
      schema: RESULT_SCHEMA,
      command: "capture",
      status: "not-failing",
      reason: "The test passes, so there is no failure to hand off.",
      test: testInfo,
      case: null,
      durationMs: outcome.durationMs,
    };
  }
  if (outcome.status !== "failed") {
    return {
      schema: RESULT_SCHEMA,
      command: "capture",
      status: "inconclusive",
      reason: redact(outcome.diagnostic ?? `Test status: ${outcome.status}`, { repoRoots: roots }),
      test: testInfo,
      case: null,
      durationMs: outcome.durationMs,
    };
  }

  const signature = extractSignature(outcome.failure ?? "", roots);
  const excerpt = clip(trimStack(redact(outcome.failure ?? "", { repoRoots: roots })), 4000);
  const git = await readGitState(loaded.repoRoot);
  const created = options.now ?? new Date();
  const attempts = (options.attempts ?? [])
    .map((a) => clip(redact(a, { repoRoots: roots }), 500).trim())
    .filter((a) => a.length > 0)
    .slice(0, 20)
    .map((summary) => ({ summary }));

  const draft: ReproCase = {
    schema: CASE_SCHEMA,
    id: `${options.test}-${signature.hash}`.slice(0, 100),
    createdAt: created.toISOString(),
    tool: { name: TOOL_NAME, version: TOOL_VERSION },
    goal: clip(redact(options.goal ?? entry.goal ?? `Make "${entry.name}" pass`, { repoRoots: roots }), 500),
    test: { id: options.test, runner: entry.runner, file: entry.file, name: entry.name },
    expected: clip(redact(entry.expected ?? "The test passes.", { repoRoots: roots }), 500),
    requirements: {
      node: entry.requirements?.node ?? DEFAULT_NODE_RANGE,
      runner: entry.runner,
      runnerMajor: majorOf(runner.version) ?? 0,
    },
    environment: runtimeEnvironment(runner),
    git,
    fingerprints: {
      dependencies: fingerprintDependencies(loaded.repoRoot),
      files: fingerprintFiles(loaded.repoRoot, trackedFiles(entry)),
    },
    failure: { status: "failed", signature, excerpt },
    attempts,
  };
  // The tool must never write a case it would itself reject.
  const checked = CaseSchema.parse(draft);
  return {
    schema: RESULT_SCHEMA,
    command: "capture",
    status: "captured",
    reason: `Captured ${signature.errorName}: ${clip(signature.message, 200)}`,
    test: testInfo,
    case: checked,
    durationMs: outcome.durationMs,
  };
}

export function captureExitCode(result: CaptureResult): ExitCodeValue {
  if (result.status === "captured") return ExitCode.ok;
  if (result.status === "not-failing") return ExitCode.notFailing;
  return ExitCode.inconclusive;
}

// ---------------------------------------------------------------- replay

export type Verdict = "reproduced" | "different-failure" | "fixed" | "inconclusive" | "incompatible";
export const VERDICTS: Verdict[] = ["reproduced", "different-failure", "fixed", "inconclusive", "incompatible"];

export interface RuntimeChange {
  field: "node" | "platform" | "arch" | "runnerVersion";
  captured: string;
  current: string | null;
  changed: boolean;
}

export interface EnvironmentReport {
  runtime: RuntimeChange[];
  files: FileChange[];
  dependencies: FileChange[];
  git: { captured: GitState | null; current: GitState | null; changed: boolean };
  /** Differences between the case and the local allowlist entry for the same test id. */
  definition: Array<{ field: "file" | "name"; captured: string; current: string }>;
}

export interface ReplayResult {
  schema: typeof RESULT_SCHEMA;
  command: "replay";
  caseId: string;
  verdict: Verdict;
  reason: string;
  /** Extra sentences explaining an incompatible requirement or an inconclusive run. */
  explanation: string[];
  test: { id: string; file: string; name: string };
  signature: { captured: FailureSignature; current: FailureSignature | null };
  differences: SignatureDifference[];
  /** Environment changes are reported separately from the verdict. */
  environment: EnvironmentReport | null;
  durationMs: number;
}

export interface ReplayOptions {
  repo: string;
  caseData: ReproCase;
  config?: string;
  timeoutMs?: number;
}

function environmentReport(
  loaded: LoadedConfig,
  entry: TestEntry | undefined,
  c: ReproCase,
  runner: RunnerInfo | null,
  git: GitState | null,
): EnvironmentReport {
  const current = {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    runnerVersion: runner?.version ?? null,
  };
  const runtime: RuntimeChange[] = (["node", "platform", "arch", "runnerVersion"] as const).map((field) => ({
    field,
    captured: c.environment[field],
    current: current[field],
    changed: c.environment[field] !== current[field],
  }));
  const fileList = c.fingerprints.files.map((f) => f.path);
  const files = compareFiles(c.fingerprints.files, fingerprintFiles(loaded.repoRoot, fileList));
  const deps = fingerprintDependencies(loaded.repoRoot);
  const capturedDeps = [c.fingerprints.dependencies.manifest, c.fingerprints.dependencies.lockfile].filter(
    (d): d is NonNullable<typeof d> => d !== null,
  );
  const currentDeps = [deps.manifest, deps.lockfile].filter((d): d is NonNullable<typeof d> => d !== null);
  const dependencies = compareFiles(capturedDeps, currentDeps);
  for (const d of currentDeps) {
    if (!capturedDeps.some((x) => x.path === d.path)) dependencies.push({ path: d.path, status: "added" });
  }
  const definition: EnvironmentReport["definition"] = [];
  if (entry && entry.file !== c.test.file) definition.push({ field: "file", captured: c.test.file, current: entry.file });
  if (entry && entry.name !== c.test.name) definition.push({ field: "name", captured: c.test.name, current: entry.name });
  return {
    runtime,
    files,
    dependencies,
    git: {
      captured: c.git,
      current: git,
      changed: (c.git?.commit ?? null) !== (git?.commit ?? null) || (c.git?.dirty ?? false) !== (git?.dirty ?? false),
    },
    definition,
  };
}

function incompatibility(c: ReproCase, entry: TestEntry, runner: RunnerInfo | null): string[] {
  const reasons: string[] = [];
  if (entry.runner !== c.test.runner) {
    reasons.push(`The case was captured with ${c.test.runner}, but the local allowlist now runs this test with ${entry.runner}.`);
  }
  if (!satisfies(process.version, c.requirements.node)) {
    reasons.push(
      `The case requires Node.js ${c.requirements.node}, but this machine runs ${process.version}. Switch Node.js versions or capture the failure again here.`,
    );
  }
  const required = entry.requirements?.node;
  if (required && !satisfies(c.environment.node, required)) {
    reasons.push(
      `The repository now requires Node.js ${required}, but the failure was captured on ${c.environment.node}. The original run no longer meets the project's requirement; capture it again under the new requirement.`,
    );
  }
  if (runner) {
    const major = majorOf(runner.version);
    if (major !== c.requirements.runnerMajor) {
      reasons.push(
        `The case was captured with ${c.requirements.runner} ${c.requirements.runnerMajor}.x, but this repository has ${c.requirements.runner} ${runner.version}. Failure messages are not comparable across major versions.`,
      );
    }
  }
  return reasons;
}

function verdictFromOutcome(
  c: ReproCase,
  outcome: RunOutcome,
  roots: string[],
): Pick<ReplayResult, "verdict" | "reason" | "explanation" | "differences"> & { current: FailureSignature | null } {
  switch (outcome.status) {
    case "passed":
      return { verdict: "fixed", reason: "The test now passes.", explanation: [], differences: [], current: null };
    case "missing":
      return {
        verdict: "inconclusive",
        reason: "The test no longer exists, so the failure cannot be checked.",
        explanation: [redact(outcome.diagnostic ?? "", { repoRoots: roots })].filter(Boolean),
        differences: [],
        current: null,
      };
    case "skipped":
    case "error":
      return {
        verdict: "inconclusive",
        reason: outcome.status === "skipped" ? "The test was skipped." : "The test runner did not produce a result for this test.",
        explanation: [clip(redact(outcome.diagnostic ?? "", { repoRoots: roots }), 1500)].filter(Boolean),
        differences: [],
        current: null,
      };
    case "failed": {
      const current = extractSignature(outcome.failure ?? "", roots);
      const differences = diffSignatures(c.failure.signature, current);
      if (current.hash === c.failure.signature.hash && differences.length === 0) {
        return { verdict: "reproduced", reason: "Same failure reproduced.", explanation: [], differences, current };
      }
      const fields = differences.map((d) => (d.field === "errorName" ? "error type" : d.field)).join(", ");
      return {
        verdict: "different-failure",
        reason: `The test still fails, but differently (changed: ${fields || "signature"}).`,
        explanation: [],
        differences,
        current,
      };
    }
  }
}

export async function replay(options: ReplayOptions): Promise<ReplayResult> {
  const started = Date.now();
  const c = options.caseData;
  const loaded = loadConfig(options.repo, options.config);
  const roots = repoRootsOf(loaded.repoRoot);
  const entry = getAllowedTest(loaded, c.test.id);
  const runner = resolveVitest(loaded.repoRoot);
  const git = await readGitState(loaded.repoRoot);
  const environment = environmentReport(loaded, entry, c, runner, git);
  const base = {
    schema: RESULT_SCHEMA,
    command: "replay" as const,
    caseId: c.id,
    test: entry ? { id: c.test.id, file: entry.file, name: entry.name } : { ...c.test },
    environment,
  };
  const finish = (
    partial: Pick<ReplayResult, "verdict" | "reason" | "explanation" | "differences">,
    current: FailureSignature | null,
  ): ReplayResult => ({
    ...base,
    ...partial,
    signature: { captured: c.failure.signature, current },
    durationMs: Date.now() - started,
  });

  if (!entry) {
    return finish(
      {
        verdict: "inconclusive",
        reason: `Test id "${c.test.id}" is not in this repository's allowlist, so it was not run.`,
        explanation: ["The test may have been removed or renamed. Only tests listed in reprorelay.config.json can be replayed."],
        differences: [],
      },
      null,
    );
  }
  const reasons = incompatibility(c, entry, runner);
  if (reasons.length > 0) {
    return finish({ verdict: "incompatible", reason: "A requirement changed, so the result would not be comparable.", explanation: reasons, differences: [] }, null);
  }
  if (!runner) {
    return finish(
      {
        verdict: "inconclusive",
        reason: "Vitest is not installed for this repository.",
        explanation: ["Install the repository's dependencies (for example `npm ci`) and replay again."],
        differences: [],
      },
      null,
    );
  }
  const outcome = await runVitestTest(runner, {
    repoRoot: loaded.repoRoot,
    file: entry.file,
    name: entry.name,
    timeoutMs: entry.timeoutMs ?? options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  const { current, ...partial } = verdictFromOutcome(c, outcome, roots);
  return finish(partial, current);
}

export function verdictExitCode(verdict: Verdict): ExitCodeValue {
  switch (verdict) {
    case "reproduced":
      return ExitCode.ok;
    case "fixed":
      return ExitCode.fixed;
    case "different-failure":
      return ExitCode.differentFailure;
    case "inconclusive":
      return ExitCode.inconclusive;
    case "incompatible":
      return ExitCode.incompatible;
  }
}

/** Stable short digest of a case, useful for logs. */
export function caseDigest(c: ReproCase): string {
  return createHash("sha256").update(JSON.stringify(c)).digest("hex").slice(0, 12);
}
