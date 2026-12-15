import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "<redacted:private-key>"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "<redacted:jwt>"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "<redacted:aws-key>"],
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, "<redacted:github-token>"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, "<redacted:github-token>"],
  [/\bsk-[A-Za-z0-9_-]{20,}\b/g, "<redacted:api-key>"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, "<redacted:slack-token>"],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g, "$1 <redacted>"],
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s:/@]+:[^\s@/]+@/gi, "$1<redacted>@"],
  [
    /\b((?:api[_-]?key|secret|token|password|passwd|pwd|access[_-]?key|client[_-]?secret)["']?\s*[:=]\s*)(["']?)[^\s"',;]+\2/gi,
    "$1$2<redacted>$2",
  ],
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function realPath(p: string): string {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return p;
  }
}

function pathVariants(p: string): string[] {
  const variants = new Set<string>();
  const add = (v: string) => {
    if (v && v.length > 1) variants.add(v);
  };
  add(p);
  add(p.replace(/\\/g, "/"));
  if (process.platform === "win32") add(p.replace(/\//g, "\\"));
  // file:///abs/path form
  const posix = p.replace(/\\/g, "/");
  add(`file://${posix.startsWith("/") ? "" : "/"}${posix}`);
  return [...variants].sort((a, b) => b.length - a.length);
}

export interface RedactOptions {
  /** Absolute paths of the repository root (and its real path). Replaced by `<repo>`. */
  repoRoots?: string[];
  /** Extra absolute paths to replace by a label. */
  extraPaths?: Array<{ path: string; label: string }>;
}

/** Remove colour codes, personal paths, temporary noise and secrets from free text. */
export function redact(text: string, options: RedactOptions = {}): string {
  let out = text.replace(ANSI, "").replace(/\r\n/g, "\n");

  const replacements: Array<{ path: string; label: string }> = [];
  for (const root of options.repoRoots ?? []) replacements.push({ path: root, label: "<repo>" });
  for (const extra of options.extraPaths ?? []) replacements.push(extra);
  const tmp = os.tmpdir();
  replacements.push({ path: tmp, label: "<tmp>" });
  const realTmp = realPath(tmp);
  if (realTmp !== tmp) replacements.push({ path: realTmp, label: "<tmp>" });
  const home = os.homedir();
  if (home && home !== "/") {
    replacements.push({ path: home, label: "~" });
    const realHome = realPath(home);
    if (realHome !== home) replacements.push({ path: realHome, label: "~" });
  }

  const expanded: Array<{ path: string; label: string }> = [];
  for (const r of replacements) {
    for (const v of pathVariants(path.resolve(r.path))) expanded.push({ path: v, label: r.label });
  }
  expanded.sort((a, b) => b.path.length - a.path.length);
  for (const r of expanded) {
    // Windows paths are case-insensitive and runners may print c:\ or C:\.
    // Only whole path segments: /Users/runner must not eat part of /Users/runneradmin.
    const flags = process.platform === "win32" ? "gi" : "g";
    out = out.replace(new RegExp(`${escapeRegExp(r.path)}(?![\\w.-])`, flags), r.label);
  }

  // Generic personal and temporary locations that were not covered above.
  out = out
    .replace(/[A-Za-z]:[\\/]Users[\\/][^\\/\s:)"']+/g, "~")
    .replace(/\/(?:Users|home)\/[^/\s:)"']+/g, "~")
    .replace(/\/(?:private\/)?var\/folders\/[^\s:)"']+/g, "<tmp>")
    .replace(/(?<![\w.])\/tmp\/[^\s:)"']+/g, "<tmp>");

  for (const [pattern, replacement] of SECRET_PATTERNS) out = out.replace(pattern, replacement);

  // Volatile noise.
  out = out
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g, "<time>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>")
    .replace(/\b0x[0-9a-f]{6,}\b/gi, "<addr>")
    .replace(/\(\s*\d+(?:\.\d+)?\s*(?:ms|s)\s*\)/g, "(<duration>)")
    .replace(/\bin \d+(?:\.\d+)?\s?(?:ms|s)\b/g, "in <duration>");

  return out
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();
}

/** Truncate text to a maximum number of characters, marking the cut. */
const STACK_FRAME = /^\s*at\s/;
const NOISE_FRAME = /node_modules[\\/]|\(node:|\bnode:internal|<anonymous>/;

/**
 * Keep an error excerpt readable: drop stack frames from dependencies and Node internals,
 * and collapse what was removed into a single line.
 */
export function trimStack(text: string): string {
  const out: string[] = [];
  let dropped = 0;
  for (const line of text.split("\n")) {
    if (STACK_FRAME.test(line) && NOISE_FRAME.test(line)) {
      dropped += 1;
      continue;
    }
    if (dropped > 0) {
      out.push(`    … ${dropped} frame(s) from dependencies omitted`);
      dropped = 0;
    }
    out.push(line);
  }
  if (dropped > 0) out.push(`    … ${dropped} frame(s) from dependencies omitted`);
  return out.join("\n");
}

export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 14))}\n…[truncated]`;
}
