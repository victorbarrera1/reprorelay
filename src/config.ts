import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ReproRelayError } from "./errors.js";
import { isSafeRelativePath } from "./paths.js";
import { isValidRange } from "./semver.js";
import { CONFIG_FILE, CONFIG_SCHEMA } from "./version.js";

export const TEST_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const relPath = z.string().refine(isSafeRelativePath, "must be a relative path inside the repository");
const range = z.string().max(64).refine(isValidRange, "must be a version range such as >=20");

export const TestEntrySchema = z.strictObject({
  runner: z.enum(["vitest"]),
  file: relPath,
  /** Full test name: describe titles and test title joined by " > ", e.g. "cart > applies a discount". */
  name: z.string().min(1).max(300),
  goal: z.string().max(500).optional(),
  expected: z.string().max(500).optional(),
  relevantFiles: z.array(relPath).max(50).optional(),
  requirements: z.strictObject({ node: range.optional() }).optional(),
  timeoutMs: z.number().int().min(1000).max(600_000).optional(),
});

export const ConfigSchema = z.strictObject({
  $schema: z.string().optional(),
  schema: z.literal(CONFIG_SCHEMA),
  tests: z.record(z.string().regex(TEST_ID, "test ids use letters, digits, '.', '_' or '-'"), TestEntrySchema),
});

export type TestEntry = z.infer<typeof TestEntrySchema>;
export type ReproConfig = z.infer<typeof ConfigSchema>;

export interface LoadedConfig {
  repoRoot: string;
  configPath: string;
  config: ReproConfig;
}

export function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => `${i.path.length ? "$." + i.path.join(".") : "$"}: ${i.message}`);
}

/**
 * Load the trusted, repository-owned allowlist of tests. Nothing in a case file can add to it.
 */
export function loadConfig(repoRoot: string, configPath?: string): LoadedConfig {
  const root = path.resolve(repoRoot);
  const file = path.resolve(root, configPath ?? CONFIG_FILE);
  if (!fs.existsSync(file)) {
    throw new ReproRelayError(
      "CONFIG_MISSING",
      `No ${CONFIG_FILE} found in ${root}. Add one that lists the tests ReproRelay may run.`,
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new ReproRelayError("CONFIG_INVALID", `Cannot parse ${path.basename(file)}: ${(err as Error).message}`);
  }
  const parsed = ConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ReproRelayError("CONFIG_INVALID", `Invalid ${path.basename(file)}`, formatZodIssues(parsed.error));
  }
  return { repoRoot: root, configPath: file, config: parsed.data };
}

export function getAllowedTest(loaded: LoadedConfig, id: string): TestEntry | undefined {
  return Object.hasOwn(loaded.config.tests, id) ? loaded.config.tests[id] : undefined;
}
