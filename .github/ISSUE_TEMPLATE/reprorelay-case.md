---
name: Failing test handoff (ReproRelay)
about: Hand a failing test to another person or coding agent with a replayable case
title: "Failing test: <test id>"
labels: ["bug", "reprorelay"]
---

<!--
1. Capture the failure:      reprorelay capture --test <id> --out case.json --attempt "<what you tried>"
2. Render the issue body:    reprorelay card case.json --issue
3. Paste the output below and attach case.json to this issue.
The case only names a test id. Whoever replays it runs the test listed under that id in
their own reprorelay.config.json, so nothing in this issue is executed.
-->

## Failing test handoff

<!-- Paste the output of `reprorelay card case.json --issue` here. -->

## Case file

- [ ] `case.json` is attached
- [ ] `reprorelay validate case.json` reports a valid case

## Receiver checklist

- [ ] `reprorelay replay case.json` reports **reproduced** before any change
- [ ] Fix applied without repeating the discarded attempts
- [ ] `reprorelay replay case.json` reports **fixed**
