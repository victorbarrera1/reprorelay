# Evidence for 0.1.0

Recorded on 2026-12-15 in a fresh `git clone` of the `release/0.1.0` branch
(Linux x86_64, Node.js v22.23.5, npm 10.9.9). Files are the unedited command output, except the
clone path, shown as `<clean clone>`.

| File | Command | Result |
|---|---|---|
| `install.txt` | `npm ci` | exit 0, 0 vulnerabilities |
| `typecheck.txt` | `npm run typecheck` | exit 0 |
| `test.txt` | `npm test` | 9 files, 55 tests passed |
| `test-verbose.txt` | `npx vitest run --reporter=verbose` | the 55 tests by name |
| `demo.txt` | `npm run demo` | capture, reproduced, fixed: all PASS |
| `mcp-smoke.txt` | `npm run test:mcp` | 7/7 MCP checks passed |
| `claude-code-detection.txt` | `claude mcp get` / `claude mcp list` | project file parsed; server `√ Connected`; no tool call made |

Not recorded here: the Codex, Cursor and Antigravity clients. macOS, Windows and Node 24 are
covered by GitHub Actions, where all six jobs passed after the Windows and macOS fixes
(58 tests by then).
