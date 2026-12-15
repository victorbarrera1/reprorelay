# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-15

### Added

- `reprorelay capture`: runs one allowlisted Vitest test and writes a portable `case.json`
  (`reprorelay.case/v1`) plus a Markdown card.
- `reprorelay replay`: re-runs the case in a new process and returns `reproduced`,
  `different-failure`, `fixed`, `inconclusive` or `incompatible`, with an environment report
  kept apart from the verdict.
- `validate`, `card` (with `--issue`), `list` and `mcp` commands; `--json` output
  (`reprorelay.result/v1`) and documented exit codes.
- MCP server over stdio with the `capture` and `replay` tools, confined to `--root`.
- Redaction of personal paths, secrets and temporary noise; rejection of cases that carry
  executable-looking keys.
- Example cart project, example cases, client configuration files for Claude Code, Codex,
  Cursor and Antigravity, issue template, JSON Schemas and a 20-second demo.

### Fixed (before the first tag was published)

- Windows: the error cause is found when the repository path arrives as an 8.3 short name,
  and paths compare without case.
- Redaction replaces paths only at folder boundaries and also hides `C:/Users/<name>`.
- Line endings are fixed to LF with `.gitattributes`.
