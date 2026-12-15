# Demo script (20 seconds)

Command: `npm run demo`. It builds, then runs the three steps on a temporary copy of
`examples/cart`. The last measured run took 1.9 s after the build.

| Time | On screen | Voice-over |
|---|---|---|
| 0–4 s | `reprorelay capture --test cart-total --out handoff/case.json` → `CAPTURED`, signature `7466ea30afc227a4` | "Agent A finds a bug: the discounted cart total is 94 instead of 90. It captures it." |
| 4–10 s | `reprorelay replay handoff/case.json` in a second terminal → `REPRODUCED`, environment unchanged | "Agent B has no chat history, only the case. Replay runs the allowlisted test in a new process: same failure." |
| 10–14 s | `fix src/cart.ts` | "B fixes the discount." |
| 14–20 s | `reprorelay replay handoff/case.json` → `FIXED`, `src/cart.ts modified`; `Demo passed` | "The same case now says fixed, and the environment report shows which file changed. The case never carried a command." |

To record it as a GIF, run the demo in an 100×30 terminal with a tool such as `vhs` or
`asciinema` + `agg`; no recording is included in 0.1.0.
