import type { ReproCase } from "./case.js";

function fence(text: string, lang = ""): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${lang}\n${text}\n${ticks}`;
}

/** Inline text that cannot break out into Markdown structure or HTML. */
function inline(text: string): string {
  return text.replace(/[\r\n]+/g, " ").replace(/[<>]/g, (c) => (c === "<" ? "&lt;" : "&gt;")).replace(/([\\`*_[\]|])/g, "\\$1");
}

export interface CardOptions {
  /** Render as a GitHub issue body (adds a checklist for the receiver). */
  issue?: boolean;
  /** File name of the case to reference in the replay instructions. */
  caseFileName?: string;
}

/** Human-readable summary of a case. Pure text: nothing in it is executed by ReproRelay. */
export function renderCard(c: ReproCase, options: CardOptions = {}): string {
  const file = options.caseFileName ?? "case.json";
  const sig = c.failure.signature;
  const lines: string[] = [];
  lines.push(options.issue ? `## Failing test handoff: ${inline(c.test.id)}` : `# ReproRelay case: ${inline(c.test.id)}`);
  lines.push("");
  lines.push(`**Goal:** ${inline(c.goal)}`);
  lines.push(`**Expected:** ${inline(c.expected)}`);
  lines.push("");
  lines.push("## Replay");
  lines.push("");
  lines.push("The case only names a test id. Your local `reprorelay.config.json` decides which test runs.");
  lines.push("");
  lines.push(fence(`reprorelay replay ${file}`, "bash"));
  lines.push("");
  lines.push("## Test");
  lines.push("");
  lines.push(`| Field | Value |`);
  lines.push(`|---|---|`);
  lines.push(`| Test id | ${inline(c.test.id)} |`);
  lines.push(`| Runner | ${inline(c.test.runner)} ${inline(c.environment.runnerVersion)} |`);
  lines.push(`| File | ${inline(c.test.file)} |`);
  lines.push(`| Name | ${inline(c.test.name)} |`);
  lines.push(`| Requirements | Node.js ${inline(c.requirements.node)}, ${inline(c.requirements.runner)} ${c.requirements.runnerMajor}.x |`);
  lines.push("");
  lines.push("## Observed failure");
  lines.push("");
  lines.push(`- Error type: ${inline(sig.errorName)}`);
  lines.push(`- Message: ${inline(sig.message)}`);
  lines.push(`- Cause: ${inline(sig.cause ?? "unknown")}`);
  lines.push(`- Signature: ${sig.hash}`);
  lines.push("");
  lines.push(fence(c.failure.excerpt, "text"));
  lines.push("");
  lines.push("## Discarded attempts");
  lines.push("");
  if (c.attempts.length === 0) lines.push("None recorded.");
  else for (const a of c.attempts) lines.push(`- ${inline(a.summary)}`);
  lines.push("");
  lines.push("## Captured state");
  lines.push("");
  lines.push(`- Captured: ${c.createdAt} with ${inline(c.tool.name)} ${inline(c.tool.version)}`);
  lines.push(`- Runtime: Node.js ${inline(c.environment.node)} on ${inline(c.environment.platform)}/${inline(c.environment.arch)}`);
  lines.push(
    `- Git: ${c.git ? `${c.git.commit.slice(0, 12)}${c.git.branch ? ` (${inline(c.git.branch)})` : ""}${c.git.dirty ? ", uncommitted changes" : ""}` : "not a Git repository"}`,
  );
  const deps = [c.fingerprints.dependencies.manifest, c.fingerprints.dependencies.lockfile].filter((d) => d !== null);
  lines.push(`- Dependencies: ${deps.length ? deps.map((d) => `${inline(d.path)} ${d.sha256 ? d.sha256.slice(0, 12) : "unreadable"}`).join(", ") : "none found"}`);
  for (const f of c.fingerprints.files) lines.push(`- File ${inline(f.path)}: ${f.sha256 ? f.sha256.slice(0, 12) : "missing"}`);
  if (options.issue) {
    lines.push("");
    lines.push("## Receiver checklist");
    lines.push("");
    lines.push(`- [ ] \`reprorelay replay ${file}\` reports **reproduced** before any change`);
    lines.push("- [ ] Fix applied without repeating the discarded attempts");
    lines.push(`- [ ] \`reprorelay replay ${file}\` reports **fixed**`);
  }
  lines.push("");
  lines.push(`<sub>Case ${inline(c.id)} · schema ${c.schema}</sub>`);
  return lines.join("\n") + "\n";
}
