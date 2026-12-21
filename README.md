# ReproRelay

**Hand a failing test from one coding agent to another as a safe, replayable case.**

[Español](README.es.md) · [Docs](docs/) · [Case format](docs/case-format.md) · [Security](docs/security.md)

![reprorelay demo in the terminal](docs/demo.gif)

One agent (or person) finds a bug and captures it into `case.json`. Another agent, in a fresh
session with no chat history, replays the case and gets a clear verdict: the same failure,
a different failure, fixed, inconclusive, or incompatible. The case is data only. It never
carries commands: replay looks the test id up in *your* local allowlist and runs only that test.

```bash
reprorelay capture --test cart-total --out case.json   # session A
reprorelay replay case.json                            # session B, no history needed
```

## What it looks like

This is real output from `npm run demo` (an example cart whose discounted total is wrong:
60×1 + 20×2 with 10% off should be 90, the code returns 94):

```text
── Terminal A · capture ──  $ reprorelay capture --test cart-total --out handoff/case.json --attempt Rounded each line before summing; total still 94
ReproRelay capture · cart-total
Test      test/cart.test.ts › cart > applies a 10% discount to the whole cart
Status    CAPTURED · Captured AssertionError: expected 94 to be 90 // Object.is equality
Signature 7466ea30afc227a4 · AssertionError at test/cart.test.ts
Attempts  1 recorded
Wrote     handoff/case.json and handoff/case.md

── Terminal B · replay (no chat history) ──  $ reprorelay replay handoff/case.json --expect reproduced
ReproRelay replay · case cart-total-7466ea30afc227a4
Test      cart-total (test/cart.test.ts › cart > applies a 10% discount to the whole cart)
Verdict   REPRODUCED · Same failure reproduced.
Captured  AssertionError: expected 94 to be 90 // Object.is equality (at test/cart.test.ts)
Now       AssertionError: expected 94 to be 90 // Object.is equality (at test/cart.test.ts)
Environment (reported separately from the verdict)
  runtime       unchanged
  files         unchanged
  dependencies  unchanged
  git           not a repository

── Terminal B · same case after the fix ──  $ reprorelay replay handoff/case.json --expect fixed
Verdict   FIXED · The test now passes.
Environment (reported separately from the verdict)
  files         src/cart.ts modified

Demo passed in 1.9s
```

(Temporary paths shortened; the full log is in [`docs/evidence/demo.txt`](docs/evidence/demo.txt).)

## Why ReproRelay

Agent hand-off tools such as projectmem, agent-handoff or mcp-agent-handoff pass *context*:
notes, memory and summaries of what happened. Bug-bundle tools such as FailTrace focus on
collecting artifacts from flaky runs. ReproRelay does one narrower thing: it turns **one
failing test** into a case that the next session can re-run and judge, and it refuses to let
the case decide what gets executed.

| | ReproRelay |
|---|---|
| What travels | Goal, test id, expected result, normalized error signature, discarded attempts, Git revision, dependency and file fingerprints |
| What is removed | Personal paths, secrets (tokens, keys, credentials in URLs), ANSI codes, timestamps, UUIDs, durations |
| What runs on replay | Only the test whose id is in the receiver's local `reprorelay.config.json`, in a new process |
| What you get back | A verdict (`reproduced`, `different-failure`, `fixed`, `inconclusive`, `incompatible`) plus an environment report kept apart from it |

## Install

Requirements: Node.js 22.12 or newer, and a project that uses Vitest (the only runner in 0.1.0).

The package is **not published to npm yet**. Install from a clone:

```bash
git clone https://github.com/victorbarrera1/reprorelay.git
cd reprorelay
npm ci
npm run build
npm install -g .        # puts `reprorelay` and `reprorelay-mcp` on your PATH
```

## Quick start

1. Add `reprorelay.config.json` to the repository under test. This is the **trusted allowlist**:

   ```json
   {
     "schema": "reprorelay.config/v1",
     "tests": {
       "cart-total": {
         "runner": "vitest",
         "file": "test/cart.test.ts",
         "name": "cart > applies a 10% discount to the whole cart",
         "goal": "Make the cart total apply the discount to every line",
         "expected": "A 10% discount on a cart worth 100 totals 90",
         "relevantFiles": ["src/cart.ts"],
         "requirements": { "node": ">=20" },
         "timeoutMs": 60000
       }
     }
   }
   ```

2. Capture the failure (writes `case.json` and a Markdown card `case.md`):

   ```bash
   reprorelay capture --test cart-total --out case.json \
     --attempt "Rounded each line before summing; total still 94"
   ```

3. In another session, on another machine or in another agent, replay it:

   ```bash
   reprorelay replay case.json            # exit 0 = reproduced
   reprorelay replay case.json --json     # versioned JSON (reprorelay.result/v1)
   ```

4. Turn the case into an issue body: `reprorelay card case.json --issue`.

Try it on the bundled example: `npm run demo`.

## CLI

| Command | What it does |
|---|---|
| `capture --test <id>` | Runs the allowed test; if it fails, writes the case and the card |
| `replay <case.json\|->` | Validates the case, resolves its id locally, re-runs it, prints the verdict |
| `validate <case.json\|->` | Checks the case without running anything |
| `card <case.json\|-> [--issue]` | Renders the Markdown card or a GitHub issue body |
| `list` | Lists the test ids in the local allowlist |
| `mcp [--root <dir>]` | Starts the MCP server on stdio |

Exit codes: `0` success · `2` usage · `3` invalid or unsafe case · `4` config error or id not
allowed · `5` capture found a passing test · `10` fixed · `11` different failure ·
`12` inconclusive · `13` incompatible · `20` `--expect` did not match · `1` internal.
Full reference: [docs/cli.md](docs/cli.md).

## Use it from your agent (MCP)

`reprorelay mcp --root .` starts a stdio MCP server (logs go to stderr) with two tools,
`capture` and `replay`. Ready-made configuration files are in
[`examples/clients/`](examples/clients/):

| Client | File in your repo | Status in 0.1.0 |
|---|---|---|
| Claude Code | `.mcp.json` | **Partially verified.** Claude Code 2.1.347 on Linux parsed the file and `claude mcp list` reported the server as `√ Connected`. A tool call made from a Claude Code conversation has **not** been tested yet. |
| OpenAI Codex | `.codex/config.toml` | **Pending.** Format taken from the Codex docs; not run. |
| Cursor | `.cursor/mcp.json` | **Pending.** Format not run and not checked against current Cursor docs. |
| Google Antigravity | `.agents/mcp_config.json` | **Pending.** Format taken from the Antigravity docs; not run. |

The MCP protocol itself is tested with the official SDK client: `npm run test:mcp` runs
initialize, tools/list, capture, replay (reproduced and fixed), an unsafe-case rejection and a
path-escape rejection. Details: [docs/mcp.md](docs/mcp.md).

## Safety model

- A case is validated against a strict schema (unknown keys are rejected) and limited to 256 KB.
- Keys that look executable anywhere in the case (`command`, `script`, `env`, `args`, `hooks`,
  `setup`, …) make the case **unsafe** and it is refused with exit code `3`.
- The test file and name come from the local allowlist, never from the case. If they differ,
  the difference is reported.
- Tests run with `shell: false`, a clean environment and a timeout.
- The MCP server only reads and writes inside `--root`.

More in [docs/security.md](docs/security.md).

## Limitation

Only **Vitest** is supported in 0.1.0, and a case captures one test. The error signature uses
the error name, a normalized message and the first stack frame inside the repository, so a
refactor that moves the failing code to another file is reported as `different-failure`
even when the bug is the same.

## Development

```bash
npm ci
npm run build
npm test          # unit + integration tests (Vitest)
npm run demo      # capture → replay → fix → replay
npm run test:mcp  # MCP smoke test with the official SDK client
npm run schema    # regenerate schema/*.json from the Zod schemas
```

See [CONTRIBUTING.md](CONTRIBUTING.md), [docs/architecture.md](docs/architecture.md) and
the [roadmap](docs/roadmap.md).

## License

[MIT](LICENSE) © 2026 victorbarrera1
