# Security model

ReproRelay assumes the **case is untrusted** (it may come from another agent, a chat, an issue
or a stranger) and the **local config is trusted** (it is part of the receiver's repository).

| Threat | Mitigation |
|---|---|
| A case tries to run a command | Cases have no field for commands. Executable-looking keys anywhere make the case `UNSAFE_CASE`; unknown keys make it `INVALID_CASE`. |
| A case points to another test or file | Replay resolves the id in the local allowlist and runs the allowlisted file and name. Differences are reported, never obeyed. |
| A case path escapes the repository | Paths must be relative, with no `..` or empty segments. |
| Shell injection through test names | Tests run with `spawn(process.execPath, …, { shell: false })`. The name becomes an anchored, escaped regular expression. |
| Leaking secrets or personal paths in a case | Redaction of paths, tokens, keys and credentials before the case is written; see [case format](case-format.md). |
| Huge or hostile input | 256 KB size limit and strict Zod validation before anything runs. |
| An agent using MCP to reach other folders | `--root` confines `repo`, `casePath` and `out`. |
| Environment leaking into the test | The child process gets a reduced environment (`PATH`, home and temp variables, `CI=1`, `NO_COLOR=1`, `TZ=UTC`). |

## What ReproRelay does not protect against

- The tests in your own allowlist run with your permissions. Only allowlist tests you trust.
- Redaction is pattern based. Review `case.json` before sharing it publicly.
- File and dependency fingerprints show *that* something changed, not *what* changed.

Report a vulnerability privately to the maintainer instead of opening a public issue.
