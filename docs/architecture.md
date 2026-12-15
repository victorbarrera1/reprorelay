# Architecture

ReproRelay 0.1.0 is a small TypeScript (strict, ESM) package with no runtime dependencies other
than the MCP SDK and Zod. Everything runs locally; nothing is sent over the network.

```text
             ┌──────────── src/cli-app.ts ────────────┐   ┌─ src/mcp-server.ts ─┐
             │ capture · replay · validate · card ·   │   │ tools: capture,     │
             │ list · mcp   (text or --json output)   │   │        replay       │
             └───────────────────┬────────────────────┘   └─────────┬───────────┘
                                 └──────────────┬───────────────────┘
                                         src/engine.ts
                 ┌───────────────┬──────────────┼───────────────┬──────────────────┐
           config.ts         case.ts      runner/vitest.ts   fingerprint.ts     signature.ts
       (trusted local     (untrusted     (new process,      (files, deps,      (error name +
        allowlist)         case, strict   shell:false,       git revision)      normalized msg +
                           schema)        clean env)                            first repo frame)
                                 redact.ts · semver.ts · paths.ts · card.ts
```

## Capture

1. Load `reprorelay.config.json` (the trusted allowlist) and find the test id.
2. Run that single test with the repository's own Vitest in a new Node process
   (`shell: false`, clean environment with `CI=1`, `NO_COLOR=1`, `TZ=UTC`, JSON reporter written
   to a temporary file, timeout from the config).
3. If the test passes, stop with status `not-failing` (exit 5). If it is missing, skipped or the
   runner fails, the status is `inconclusive`.
4. Build the case: redact the error text, extract the signature, hash the relevant files, the
   dependency fields of `package.json` and the lockfile, and read the Git revision if any.
5. Validate the case against the same schema replay uses, then write `case.json` and the card.

## Replay

1. Parse the case as untrusted input: size limit, strict schema, executable-key scan.
2. Resolve the case's test id in the **receiver's** allowlist. Unknown id → `inconclusive`.
3. Check requirements: runner name, the receiver's Node against the case's range, the
   receiver's own config requirements against the captured Node, and the runner's major
   version. Any mismatch → `incompatible`, with the reason.
4. Run the allowed test in a new process and compare:
   - passes → `fixed`;
   - fails with the same signature hash → `reproduced`;
   - fails with another error name, message or cause → `different-failure`, with the diff;
   - missing, skipped or runner error → `inconclusive`.
5. Report the environment separately: runtime fields, file fingerprints
   (`unchanged`, `modified`, `missing`, `added`), dependencies, Git, and whether the local
   allowlist entry differs from what the case recorded.

## Signature

`errorName` + normalized `message` + `cause`, where the cause is the first stack frame inside
the repository and outside `node_modules`, as a relative path plus `#function` when the frame
names a simple function. Line and column numbers are not part of it, so unrelated edits that
shift lines do not change the verdict. The `hash` is the first 16 hex digits of the SHA-256 of
those three fields.

## Versioned formats

| Schema id | Where |
|---|---|
| `reprorelay.case/v1` | `case.json` ([case format](case-format.md), [`schema/case.schema.json`](../schema/case.schema.json)) |
| `reprorelay.config/v1` | `reprorelay.config.json` ([`schema/config.schema.json`](../schema/config.schema.json)) |
| `reprorelay.result/v1` | every `--json` result and every MCP `structuredContent` |
