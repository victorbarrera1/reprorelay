# Case format (`reprorelay.case/v1`)

A case is a JSON file produced by `reprorelay capture`. It is **data only**. The JSON Schema
generated from the runtime validator is in [`schema/case.schema.json`](../schema/case.schema.json);
a real example is [`examples/cases/cart-total.case.json`](../examples/cases/cart-total.case.json).

| Field | Meaning |
|---|---|
| `schema` | Always `reprorelay.case/v1` |
| `id` | `<test id>-<signature hash>` |
| `createdAt` | ISO time in UTC |
| `tool` | `{ name: "reprorelay", version }` |
| `goal` | What the receiver should achieve (from `--goal` or the config) |
| `test` | `{ id, runner, file, name }`, informative only: replay uses the local allowlist |
| `expected` | The expected result, in words |
| `requirements` | `{ node, runner, runnerMajor }`: Node range and runner major the case needs |
| `environment` | `{ node, platform, arch, runnerVersion }` at capture time |
| `git` | `{ commit, branch, dirty }` or `null` outside a Git repository |
| `fingerprints.dependencies` | SHA-256 of the dependency fields of `package.json` and of the lockfile |
| `fingerprints.files` | SHA-256 of each relevant file (CRLF normalized) |
| `failure` | `{ status: "failed", signature: { errorName, message, cause, hash }, excerpt }` |
| `attempts` | `[{ summary }]`, approaches already tried and discarded |

## What is removed before writing

- Absolute paths of the repository become `<repo>`, temporary folders `<tmp>`, home folders `~`.
- Secrets: private keys, JWTs, AWS and GitHub tokens, `sk-` keys, Slack tokens, `Bearer` values,
  credentials inside URLs, and `token=`, `password=`, `secret=` style pairs.
- Noise: ANSI colour codes, ISO timestamps, UUIDs, hex addresses and durations.
- Stack frames from `node_modules` and Node internals are collapsed into one line.

## What makes a case invalid

- More than 256 KB, invalid JSON, or any field outside the schema (exit code `3`, `INVALID_CASE`).
- A key that looks executable anywhere in the document, such as `command`, `cmd`, `script`,
  `shell`, `exec`, `run`, `args`, `argv`, `env`, `hooks`, `setup`, `install`, `before`,
  `after`, `entrypoint`, `runnerArgs` or `nodeOptions` (exit code `3`, `UNSAFE_CASE`).
- Paths that are absolute or contain `..` segments.

[`examples/cases/unsafe.case.json`](../examples/cases/unsafe.case.json) is a case that is
rejected on purpose: `reprorelay validate examples/cases/unsafe.case.json` exits with `3`.
