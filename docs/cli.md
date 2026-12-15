# CLI reference

```text
reprorelay capture --test <id> [--out case.json] [--goal <text>] [--attempt <text>]...
reprorelay replay <case.json|-> [--expect <verdict>]
reprorelay validate <case.json|->
reprorelay card <case.json|-> [--issue] [--out <file>]
reprorelay list
reprorelay mcp [--root <dir>]
```

`-` reads the case from standard input. Unknown options are an error (exit `2`).

| Option | Applies to | Meaning |
|---|---|---|
| `--repo <dir>` | all | Repository with `reprorelay.config.json` (default: current directory) |
| `--config <file>` | all | Config path relative to `--repo` |
| `--json` | all | Print one JSON object with `schema: "reprorelay.result/v1"` |
| `--out <file>` | capture, card | Case path (default `case.json`) or Markdown output file |
| `--card <file>` / `--no-card` | capture | Card path (default: case path with `.md`) or no card |
| `--goal <text>` | capture | Overrides the goal from the config |
| `--attempt <text>` | capture | A discarded approach; repeat the option for several |
| `--attempts-file <file>` | capture | Discarded approaches, one per line |
| `--expect <verdict>` | replay | Exit `0` only if the verdict matches, otherwise `20` |
| `--issue` | card | Render a GitHub issue body with a receiver checklist |
| `--timeout <ms>` | capture, replay | Fallback timeout when the config has none (default 120000) |
| `--root <dir>` | mcp | Directory the MCP server may read and write |

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success: case written, replay `reproduced`, case valid, or `--expect` matched |
| 1 | Internal error |
| 2 | Usage error |
| 3 | Invalid or unsafe case |
| 4 | Config error, or test id not in the allowlist |
| 5 | Capture: the test passes, nothing to capture |
| 10 | Replay: `fixed` (the test now passes) |
| 11 | Replay: `different-failure` |
| 12 | `inconclusive` (test missing, skipped, runner missing, id not allowed on replay) |
| 13 | `incompatible` (Node or runner requirement not met) |
| 20 | Replay: `--expect` did not match |

## JSON errors

With `--json`, errors are printed as:

```json
{ "schema": "reprorelay.result/v1", "command": "replay",
  "error": { "code": "UNSAFE_CASE", "message": "…", "details": { } }, "exitCode": 3 }
```
