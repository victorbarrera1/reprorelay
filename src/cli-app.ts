import fs from "node:fs";
import path from "node:path";
import { parseArgs, type ParseArgsConfig } from "node:util";
import { renderCard } from "./card.js";
import { parseCase, readCaseFile, parseCaseText, type ReproCase } from "./case.js";
import { loadConfig } from "./config.js";
import {
  capture,
  captureExitCode,
  replay,
  VERDICTS,
  verdictExitCode,
  type CaptureResult,
  type ReplayResult,
  type Verdict,
} from "./engine.js";
import { ExitCode, ReproRelayError, type ExitCodeValue } from "./errors.js";
import { RESULT_SCHEMA, TOOL_VERSION } from "./version.js";

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  readStdin: () => Promise<string>;
  cwd: string;
}

export const HELP = `reprorelay ${TOOL_VERSION}
Hand a failing test from one coding agent (or person) to another as a safe, replayable case.

Usage:
  reprorelay capture --test <id> [--out case.json] [--goal <text>] [--attempt <text>]...
  reprorelay replay <case.json|-> [--expect <verdict>]
  reprorelay validate <case.json|->
  reprorelay card <case.json|-> [--issue] [--out <file>]
  reprorelay list
  reprorelay mcp [--root <dir>]

Options:
  --repo <dir>           Repository with reprorelay.config.json (default: current directory)
  --config <file>        Config path relative to --repo (default: reprorelay.config.json)
  --json                 Print versioned JSON (schema ${RESULT_SCHEMA}) instead of text
  --out <file>           capture: case path (default case.json); card: write Markdown to a file
  --card <file>          capture: Markdown card path (default: case path with .md)
  --no-card              capture: do not write the Markdown card
  --goal <text>          capture: what the receiver should achieve
  --attempt <text>       capture: an approach that was tried and discarded (repeatable)
  --attempts-file <file> capture: discarded attempts, one per line
  --expect <verdict>     replay: exit 0 only for this verdict (${VERDICTS.join(", ")})
  --issue                card: render a GitHub issue body
  --timeout <ms>         Fallback timeout when the config has none (default 120000)
  -h, --help             Show this help
  -v, --version          Show the version

Exit codes:
  0  success (capture written, replay reproduced, case valid, or --expect matched)
  1  internal error             2  usage error            3  invalid or unsafe case
  4  config error / test id not allowed                   5  capture: the test passes
  10 replay: fixed (now passes) 11 replay: different failure
  12 inconclusive               13 incompatible requirement
  20 replay --expect did not match the verdict

A case never carries commands. Replay resolves the test id in the local, trusted
reprorelay.config.json and runs only that test, in a new process.
`;

const OPTIONS = {
  repo: { type: "string" },
  config: { type: "string" },
  json: { type: "boolean" },
  out: { type: "string" },
  card: { type: "string" },
  "no-card": { type: "boolean" },
  goal: { type: "string" },
  attempt: { type: "string", multiple: true },
  "attempts-file": { type: "string" },
  test: { type: "string", short: "t" },
  expect: { type: "string" },
  issue: { type: "boolean" },
  timeout: { type: "string" },
  root: { type: "string" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} satisfies ParseArgsConfig["options"];

type Values = ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>["values"];

function usage(message: string): ReproRelayError {
  return new ReproRelayError("USAGE", message, ["Run `reprorelay --help` for usage."]);
}

function parseTimeout(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1000 || n > 600_000) throw usage("--timeout must be an integer between 1000 and 600000.");
  return n;
}

async function loadCaseArg(arg: string | undefined, io: Io): Promise<{ data: ReproCase; name: string }> {
  if (!arg) throw usage("Missing case file argument.");
  if (arg === "-") return { data: parseCaseText(await io.readStdin()), name: "case.json" };
  return { data: readCaseFile(path.resolve(io.cwd, arg)), name: arg };
}

function writeFile(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { encoding: "utf8", mode: 0o644 });
}

function rel(io: Io, file: string): string {
  const r = path.relative(io.cwd, file);
  return r && !r.startsWith("..") ? r : file;
}

function formatCapture(result: CaptureResult, files: { json?: string; card?: string }): string {
  const lines = [`ReproRelay capture · ${result.test.id}`];
  lines.push(`Test      ${result.test.file} › ${result.test.name}`);
  lines.push(`Status    ${result.status.toUpperCase()} · ${result.reason}`);
  if (result.case) {
    const sig = result.case.failure.signature;
    lines.push(`Signature ${sig.hash} · ${sig.errorName}${sig.cause ? ` at ${sig.cause}` : ""}`);
    lines.push(`Attempts  ${result.case.attempts.length} recorded`);
  }
  if (files.json) lines.push(`Wrote     ${files.json}${files.card ? ` and ${files.card}` : ""}`);
  return lines.join("\n") + "\n";
}

function formatReplay(result: ReplayResult): string {
  const lines = [`ReproRelay replay · case ${result.caseId}`];
  lines.push(`Test      ${result.test.id} (${result.test.file} › ${result.test.name})`);
  lines.push(`Verdict   ${result.verdict.toUpperCase()} · ${result.reason}`);
  for (const e of result.explanation) lines.push(`          ${e}`);
  const cap = result.signature.captured;
  lines.push(`Captured  ${cap.errorName}: ${cap.message.split("\n")[0]}${cap.cause ? ` (at ${cap.cause})` : ""}`);
  if (result.signature.current) {
    const cur = result.signature.current;
    lines.push(`Now       ${cur.errorName}: ${cur.message.split("\n")[0]}${cur.cause ? ` (at ${cur.cause})` : ""}`);
  }
  for (const d of result.differences) lines.push(`  ${d.field} changed: ${d.captured ?? "none"} → ${d.current ?? "none"}`);
  const env = result.environment;
  if (env) {
    lines.push("Environment (reported separately from the verdict)");
    const runtime = env.runtime.filter((r) => r.changed);
    lines.push(
      `  runtime       ${runtime.length ? runtime.map((r) => `${r.field} ${r.captured} → ${r.current ?? "missing"}`).join("; ") : "unchanged"}`,
    );
    const files = env.files.filter((f) => f.status !== "unchanged");
    lines.push(`  files         ${files.length ? files.map((f) => `${f.path} ${f.status}`).join("; ") : "unchanged"}`);
    const deps = env.dependencies.filter((f) => f.status !== "unchanged");
    lines.push(`  dependencies  ${deps.length ? deps.map((f) => `${f.path} ${f.status}`).join("; ") : "unchanged"}`);
    const git = env.git;
    lines.push(
      `  git           ${!git.captured && !git.current ? "not a repository" : git.changed ? `${git.captured?.commit.slice(0, 12) ?? "none"} → ${git.current?.commit.slice(0, 12) ?? "none"}${git.current?.dirty ? " (dirty)" : ""}` : "unchanged"}`,
    );
    if (env.definition.length) {
      lines.push(`  allowlist     ${env.definition.map((d) => `${d.field} "${d.captured}" → "${d.current}"`).join("; ")}`);
    }
  }
  return lines.join("\n") + "\n";
}

function errorJson(command: string, err: ReproRelayError) {
  return {
    schema: RESULT_SCHEMA,
    command,
    error: { code: err.code, message: err.message, details: err.details },
    exitCode: err.exitCode,
  };
}

/** Run the CLI and return its exit code. Never calls process.exit. */
export async function runCli(argv: string[], io: Io): Promise<ExitCodeValue> {
  let values: Values;
  let positionals: string[];
  let command = "help";
  try {
    ({ values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true }));
  } catch (err) {
    const e = usage((err as Error).message);
    io.stderr(`error: ${e.message}\n${e.details.join("\n")}\n`);
    return e.exitCode;
  }
  command = positionals[0] ?? (values.version ? "version" : "help");
  const json = Boolean(values.json);

  try {
    if (values.help || command === "help") {
      io.stdout(HELP);
      return ExitCode.ok;
    }
    if (values.version || command === "version") {
      io.stdout(json ? JSON.stringify({ schema: RESULT_SCHEMA, command: "version", version: TOOL_VERSION }) + "\n" : `${TOOL_VERSION}\n`);
      return ExitCode.ok;
    }
    const repo = path.resolve(io.cwd, values.repo ?? ".");
    const timeoutMs = parseTimeout(values.timeout);

    switch (command) {
      case "capture": {
        if (!values.test) throw usage("capture needs --test <id> (an id from reprorelay.config.json).");
        const attempts = [...(values.attempt ?? [])];
        if (values["attempts-file"]) {
          const text = fs.readFileSync(path.resolve(io.cwd, values["attempts-file"]), "utf8");
          attempts.push(...text.split(/\r?\n/).map((l) => l.replace(/^\s*[-*]\s*/, "").trim()).filter(Boolean));
        }
        const result = await capture({
          repo,
          test: values.test,
          ...(values.config !== undefined && { config: values.config }),
          ...(values.goal !== undefined && { goal: values.goal }),
          attempts,
          ...(timeoutMs !== undefined && { timeoutMs }),
        });
        const files: { json?: string; card?: string } = {};
        if (result.case) {
          const out = path.resolve(io.cwd, values.out ?? "case.json");
          writeFile(out, JSON.stringify(result.case, null, 2) + "\n");
          files.json = rel(io, out);
          if (!values["no-card"]) {
            const card = path.resolve(io.cwd, values.card ?? out.replace(/\.json$/i, "") + ".md");
            writeFile(card, renderCard(result.case, { caseFileName: path.basename(out) }));
            files.card = rel(io, card);
          }
        }
        io.stdout(json ? JSON.stringify({ ...result, files }, null, 2) + "\n" : formatCapture(result, files));
        return captureExitCode(result);
      }
      case "replay": {
        const expected = values.expect as Verdict | undefined;
        if (expected !== undefined && !VERDICTS.includes(expected)) {
          throw usage(`--expect must be one of: ${VERDICTS.join(", ")}.`);
        }
        const { data } = await loadCaseArg(positionals[1], io);
        const result = await replay({
          repo,
          caseData: data,
          ...(values.config !== undefined && { config: values.config }),
          ...(timeoutMs !== undefined && { timeoutMs }),
        });
        const code = expected === undefined ? verdictExitCode(result.verdict) : result.verdict === expected ? ExitCode.ok : ExitCode.unexpectedVerdict;
        const payload = expected === undefined ? result : { ...result, expected, matched: result.verdict === expected };
        io.stdout(json ? JSON.stringify(payload, null, 2) + "\n" : formatReplay(result));
        if (!json && expected !== undefined) {
          io.stdout(result.verdict === expected ? `Expected ${expected}: matched\n` : `Expected ${expected}: got ${result.verdict}\n`);
        }
        return code;
      }
      case "validate": {
        const { data, name } = await loadCaseArg(positionals[1], io);
        const ok = parseCase(data);
        io.stdout(
          json
            ? JSON.stringify({ schema: RESULT_SCHEMA, command: "validate", valid: true, caseId: ok.id, test: ok.test }, null, 2) + "\n"
            : `${name}: valid ${ok.schema} case for test "${ok.test.id}"\n`,
        );
        return ExitCode.ok;
      }
      case "card": {
        const { data, name } = await loadCaseArg(positionals[1], io);
        const md = renderCard(data, { issue: Boolean(values.issue), caseFileName: path.basename(name) });
        if (values.out) {
          const out = path.resolve(io.cwd, values.out);
          writeFile(out, md);
          io.stdout(json ? JSON.stringify({ schema: RESULT_SCHEMA, command: "card", file: rel(io, out) }) + "\n" : `Wrote ${rel(io, out)}\n`);
        } else {
          io.stdout(json ? JSON.stringify({ schema: RESULT_SCHEMA, command: "card", markdown: md }, null, 2) + "\n" : md);
        }
        return ExitCode.ok;
      }
      case "list": {
        const loaded = loadConfig(repo, values.config);
        const tests = Object.entries(loaded.config.tests).map(([id, t]) => ({ id, runner: t.runner, file: t.file, name: t.name }));
        io.stdout(
          json
            ? JSON.stringify({ schema: RESULT_SCHEMA, command: "list", tests }, null, 2) + "\n"
            : tests.map((t) => `${t.id.padEnd(20)} ${t.runner}  ${t.file} › ${t.name}`).join("\n") + "\n",
        );
        return ExitCode.ok;
      }
      case "mcp": {
        const { startStdioServer } = await import("./mcp-server.js");
        await startStdioServer({ root: path.resolve(io.cwd, values.root ?? values.repo ?? ".") });
        return ExitCode.ok;
      }
      default:
        throw usage(`Unknown command "${command}".`);
    }
  } catch (err) {
    const e =
      err instanceof ReproRelayError
        ? err
        : new ReproRelayError("INTERNAL", err instanceof Error ? err.message : String(err));
    if (json) io.stdout(JSON.stringify(errorJson(command, e), null, 2) + "\n");
    io.stderr(`error: ${e.message}\n${e.details.map((d) => `  ${d}`).join("\n")}${e.details.length ? "\n" : ""}`);
    return e.exitCode;
  }
}
