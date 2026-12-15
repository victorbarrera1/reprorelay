/**
 * Documented exit codes. Keep in sync with docs/cli.md.
 */
export const ExitCode = {
  ok: 0,
  internal: 1,
  usage: 2,
  invalidCase: 3,
  config: 4,
  notFailing: 5,
  fixed: 10,
  differentFailure: 11,
  inconclusive: 12,
  incompatible: 13,
  unexpectedVerdict: 20,
} as const;

export type ExitCodeValue = (typeof ExitCode)[keyof typeof ExitCode];

export type ErrorCode =
  | "USAGE"
  | "INVALID_CASE"
  | "UNSAFE_CASE"
  | "CONFIG_MISSING"
  | "CONFIG_INVALID"
  | "TEST_NOT_ALLOWED"
  | "PATH_OUTSIDE_ROOT"
  | "INTERNAL";

const exitByCode: Record<ErrorCode, ExitCodeValue> = {
  USAGE: ExitCode.usage,
  INVALID_CASE: ExitCode.invalidCase,
  UNSAFE_CASE: ExitCode.invalidCase,
  CONFIG_MISSING: ExitCode.config,
  CONFIG_INVALID: ExitCode.config,
  TEST_NOT_ALLOWED: ExitCode.config,
  PATH_OUTSIDE_ROOT: ExitCode.usage,
  INTERNAL: ExitCode.internal,
};

export class ReproRelayError extends Error {
  readonly code: ErrorCode;
  readonly details: string[];

  constructor(code: ErrorCode, message: string, details: string[] = []) {
    super(message);
    this.name = "ReproRelayError";
    this.code = code;
    this.details = details;
  }

  get exitCode(): ExitCodeValue {
    return exitByCode[this.code];
  }
}
