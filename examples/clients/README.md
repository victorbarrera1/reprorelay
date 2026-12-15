# Client configurations

Each folder holds a standalone example. Copy the file into **your own repository** at the path
shown; ReproRelay never edits client settings for you. Install the CLI first so the
`reprorelay` command is on your `PATH` (see the main README). The package is not on npm yet, so
install it from a local clone with `npm install -g .`, or replace `"reprorelay"` with
`"node"` and put the absolute path of `dist/cli.js` first in `args`.

| Client | Copy this file | To this path in your repo | Notes |
|---|---|---|---|
| Claude Code | `claude-code/.mcp.json` | `.mcp.json` | Project-scoped; Claude Code asks you to approve project servers. |
| OpenAI Codex | `codex/.codex/config.toml` | `.codex/config.toml` | Loaded only for trusted projects. `tool_timeout_sec` is raised because replay runs a test. |
| Cursor | `cursor/.cursor/mcp.json` | `.cursor/mcp.json` | Uses `${workspaceFolder}` so the server root is the open workspace. |
| Google Antigravity | `antigravity/.agents/mcp_config.json` | `.agents/mcp_config.json` | Replace the placeholder with the absolute path of your repository. |

`--root` limits the server: every `repo`, `casePath` and `out` argument must resolve inside it.

The server exposes two tools:

- `capture` with `{ "test": "cart-total", "out": "handoff/case.json", "attempts": ["..."] }`
- `replay` with `{ "casePath": "handoff/case.json" }` or `{ "case": { ... } }`

Verification status for each client is recorded in [`ENTREGA.md`](../../ENTREGA.md); only what was
actually run is marked as verified.
