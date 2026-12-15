import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clip, redact } from "./redact.js";

export interface FailureSignature {
  /** Error constructor name, e.g. AssertionError or TypeError. */
  errorName: string;
  /** Normalised, path-free error message without the stack trace. */
  message: string;
  /** First stack frame inside the repository (relative path, optional function), no line numbers. */
  cause: string | null;
  /** Short stable hash of the three fields above. */
  hash: string;
}

const FRAME = /^\s*at\s+(?:(.*?)\s+\()?((?:file:\/\/)?(?:[A-Za-z]:)?[^():]+?):(\d+):(\d+)\)?\s*$/;
const SIMPLE_FN = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?$/;

function toFsPath(raw: string): string {
  if (raw.startsWith("file://")) {
    try {
      return fileURLToPath(raw);
    } catch {
      return raw.slice("file://".length);
    }
  }
  return raw;
}

/** Resolve symlinks and Windows 8.3 short names when the path exists. */
function realPath(p: string): string {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return p;
  }
}

/** Windows paths compare without case; POSIX paths compare as they are. */
const comparable = process.platform === "win32" ? (p: string) => p.toLowerCase() : (p: string) => p;

export function hashSignature(errorName: string, message: string, cause: string | null): string {
  return createHash("sha256")
    .update(JSON.stringify([errorName, message, cause]))
    .digest("hex")
    .slice(0, 16);
}

/**
 * Build a stable signature from a raw failure message (message + stack) produced by a test runner.
 */
export function extractSignature(raw: string, repoRoots: string[]): FailureSignature {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const firstFrame = lines.findIndex((l) => FRAME.test(l));
  const messageLines = firstFrame === -1 ? lines : lines.slice(0, firstFrame);
  const frameLines = firstFrame === -1 ? [] : lines.slice(firstFrame);

  let head = redact(messageLines.join("\n"), { repoRoots });
  let errorName = "Error";
  const nameMatch = /^([A-Za-z_$][\w$]*(?:Error|Exception))(?::\s*|\s*$)/.exec(head);
  if (nameMatch?.[1]) {
    errorName = nameMatch[1];
    head = head.slice(nameMatch[0].length);
  }
  const message = clip(head.trim(), 2000);

  let cause: string | null = null;
  const roots = repoRoots.map((r) => realPath(path.resolve(r)));
  for (const line of frameLines) {
    const m = FRAME.exec(line);
    if (!m) continue;
    const fn = m[1]?.trim();
    const file = realPath(path.resolve(toFsPath(m[2] ?? "")));
    if (file.split(path.sep).includes("node_modules")) continue;
    const key = comparable(file);
    const root = roots.find((r) => key === comparable(r) || key.startsWith(comparable(r + path.sep)));
    if (!root) continue;
    const rel = path.relative(root, file).split(path.sep).join("/");
    cause = fn && SIMPLE_FN.test(fn) && !fn.startsWith("Object.") ? `${rel}#${fn}` : rel;
    break;
  }

  return { errorName, message, cause, hash: hashSignature(errorName, message, cause) };
}

export interface SignatureDifference {
  field: "errorName" | "message" | "cause";
  captured: string | null;
  current: string | null;
}

export function diffSignatures(a: FailureSignature, b: FailureSignature): SignatureDifference[] {
  const out: SignatureDifference[] = [];
  if (a.errorName !== b.errorName) out.push({ field: "errorName", captured: a.errorName, current: b.errorName });
  if (a.message !== b.message) out.push({ field: "message", captured: a.message, current: b.message });
  if (a.cause !== b.cause) out.push({ field: "cause", captured: a.cause, current: b.cause });
  return out;
}
