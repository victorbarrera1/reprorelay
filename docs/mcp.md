# MCP server

`reprorelay mcp --root <dir>` (or the `reprorelay-mcp` binary) speaks MCP over stdio. Protocol
messages go to stdout; logs go to stderr. `--root` defaults to the current directory, and every
`repo`, `casePath` and `out` argument must resolve inside it (`PATH_OUTSIDE_ROOT` otherwise).

## Tools

### `capture`

| Argument | Type | Notes |
|---|---|---|
| `test` | string | Test id from `reprorelay.config.json` (required) |
| `repo` | string | Repository, relative to the root |
| `out` | string | Where to write `case.json` (must end in `.json`); the card goes next to it |
| `goal` | string | What the receiver should achieve |
| `attempts` | string[] | Up to 20 discarded approaches |

### `replay`

| Argument | Type | Notes |
|---|---|---|
| `casePath` | string | Path to `case.json`, relative to the root |
| `case` | object | The case itself, instead of `casePath` (exactly one of the two) |
| `repo` | string | Repository, relative to the root |
| `expect` | verdict | Optional; the result says whether it matched |

Both tools return a short text and `structuredContent` with the `reprorelay.result/v1` object.
Failures set `isError: true` and include the error code.

## How it is tested

- `npm run test:mcp` starts `dist/mcp.js` with the official SDK client over stdio and checks:
  initialize, tools/list, capture, replay `reproduced`, replay `fixed` after applying the fix,
  rejection of an unsafe case, and rejection of a repository outside the root.
- `test/integration/mcp.test.ts` does the same through `reprorelay mcp`.

Client configuration files and their verification status are in
[`examples/clients/`](../examples/clients/) and in `ENTREGA.md`.
