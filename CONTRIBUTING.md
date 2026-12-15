# Contributing to ReproRelay

Thanks for helping. ReproRelay is small on purpose; please open an issue before large changes.

## Setup

```bash
npm ci
npm run build
npm test          # unit + integration (Vitest)
npm run demo      # end-to-end: capture → replay → fix → replay
npm run test:mcp  # MCP smoke test with the official SDK client
npm run typecheck
```

Node.js 22.12 or newer. Tests run real Vitest child processes, so they take a few seconds.

## Branches and commits

- Branch from `develop` as `feature/<topic>` or `fix/<topic>`; open the pull request against `develop`.
- One topic per commit. Keep code, tests, docs and formatting changes in separate commits.
- Commit messages: `type(scope): description` with `feat`, `fix`, `docs`, `test`, `chore`, `refactor`.
- `main` only receives releases (`release/x.y.z`), tagged `vX.Y.Z`.

## Rules for changes

- A case must never be able to carry something executable. Any new case field needs a test in
  `test/unit/case.test.ts` and an update to `docs/case-format.md` and `schema/` (`npm run schema`).
- Do not claim support for a client or runner without recorded evidence in `docs/evidence/`.
- New CLI output must be available as `--json` with the `reprorelay.result/v1` schema.

## Good first task

Add a `node:test` runner next to `src/runner/vitest.ts`: same `runVitestTest` result shape,
a `runner: "node-test"` option in the config schema, and an integration test with a tiny example.
