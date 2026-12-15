import fs from "node:fs";
import { z } from "zod";
import { formatZodIssues, TEST_ID } from "./config.js";
import { ReproRelayError } from "./errors.js";
import { isSafeRelativePath } from "./paths.js";
import { isValidRange } from "./semver.js";
import { CASE_SCHEMA, TOOL_NAME } from "./version.js";

export const MAX_CASE_BYTES = 256 * 1024;

const relPath = z.string().refine(isSafeRelativePath, "must be a relative path inside the repository");
const sha256 = z.string().regex(/^[0-9a-f]{64}$/, "must be a sha256 hex digest");
const fileFingerprint = z.strictObject({ path: relPath, sha256: sha256.nullable() });

export const SignatureSchema = z.strictObject({
  errorName: z.string().max(200),
  message: z.string().max(2000),
  cause: z.string().max(400).nullable(),
  hash: z.string().regex(/^[0-9a-f]{16}$/),
});

export const CaseSchema = z.strictObject({
  schema: z.literal(CASE_SCHEMA),
  id: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/),
  createdAt: z.iso.datetime(),
  tool: z.strictObject({ name: z.literal(TOOL_NAME), version: z.string().max(40) }),
  goal: z.string().max(500),
  test: z.strictObject({
    id: z.string().regex(TEST_ID),
    runner: z.enum(["vitest"]),
    file: relPath,
    name: z.string().min(1).max(300),
  }),
  expected: z.string().max(500),
  requirements: z.strictObject({
    node: z.string().max(64).refine(isValidRange, "must be a version range such as >=20"),
    runner: z.enum(["vitest"]),
    runnerMajor: z.number().int().min(0).max(1000),
  }),
  environment: z.strictObject({
    node: z.string().max(40),
    platform: z.string().max(40),
    arch: z.string().max(40),
    runnerVersion: z.string().max(40),
  }),
  git: z
    .strictObject({
      commit: z.string().regex(/^[0-9a-f]{7,64}$/),
      branch: z.string().max(200).nullable(),
      dirty: z.boolean(),
    })
    .nullable(),
  fingerprints: z.strictObject({
    dependencies: z.strictObject({
      manifest: fileFingerprint.nullable(),
      lockfile: fileFingerprint.nullable(),
    }),
    files: z.array(fileFingerprint).max(50),
  }),
  failure: z.strictObject({
    status: z.literal("failed"),
    signature: SignatureSchema,
    excerpt: z.string().max(4000),
  }),
  attempts: z.array(z.strictObject({ summary: z.string().min(1).max(500) })).max(20),
});

export type ReproCase = z.infer<typeof CaseSchema>;

/**
 * Keys that would let a case carry something executable. They are rejected with a specific
 * message even though the strict schema would also refuse them as unknown keys.
 */
const EXECUTABLE_KEYS = new Set(
  [
    "command",
    "commands",
    "cmd",
    "script",
    "scripts",
    "shell",
    "exec",
    "execute",
    "run",
    "args",
    "argv",
    "env",
    "hook",
    "hooks",
    "setup",
    "install",
    "prereplay",
    "postreplay",
    "before",
    "after",
    "entrypoint",
    "runnerargs",
    "nodeoptions",
  ].map((k) => k.toLowerCase()),
);

function findExecutableKeys(value: unknown, at = "$", out: string[] = []): string[] {
  if (Array.isArray(value)) {
    value.forEach((v, i) => findExecutableKeys(v, `${at}[${i}]`, out));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      const normalized = k.toLowerCase().replace(/[^a-z]/g, "");
      if (EXECUTABLE_KEYS.has(normalized)) out.push(`${at}.${k}`);
      findExecutableKeys(v, `${at}.${k}`, out);
    }
  }
  return out;
}

/** Validate untrusted case data. Throws ReproRelayError (INVALID_CASE / UNSAFE_CASE). */
export function parseCase(data: unknown): ReproCase {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new ReproRelayError("INVALID_CASE", "A case must be a JSON object.");
  }
  const executable = findExecutableKeys(data);
  if (executable.length > 0) {
    throw new ReproRelayError(
      "UNSAFE_CASE",
      "Rejected: the case tries to supply commands or execution settings. Cases only name a test id; the local reprorelay.config.json decides what runs.",
      executable.map((p) => `${p}: executable field is not allowed`),
    );
  }
  const parsed = CaseSchema.safeParse(data);
  if (!parsed.success) {
    throw new ReproRelayError("INVALID_CASE", "The case does not match the reprorelay.case/v1 schema.", formatZodIssues(parsed.error));
  }
  return parsed.data;
}

export function parseCaseText(text: string): ReproCase {
  if (Buffer.byteLength(text, "utf8") > MAX_CASE_BYTES) {
    throw new ReproRelayError("INVALID_CASE", `Case file is larger than ${MAX_CASE_BYTES} bytes.`);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new ReproRelayError("INVALID_CASE", `Case is not valid JSON: ${(err as Error).message}`);
  }
  return parseCase(data);
}

export function readCaseFile(file: string): ReproCase {
  let text: string;
  try {
    const stat = fs.statSync(file);
    if (stat.size > MAX_CASE_BYTES) {
      throw new ReproRelayError("INVALID_CASE", `Case file is larger than ${MAX_CASE_BYTES} bytes.`);
    }
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (err instanceof ReproRelayError) throw err;
    throw new ReproRelayError("USAGE", `Cannot read case file ${file}: ${(err as Error).message}`);
  }
  return parseCaseText(text);
}
