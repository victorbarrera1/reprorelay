# ReproRelay case: cart-total

**Goal:** Make the cart total apply the discount to every line
**Expected:** A 10% discount on a cart worth 100 totals 90

## Replay

The case only names a test id. Your local `reprorelay.config.json` decides which test runs.

```bash
reprorelay replay cart-total.case.json
```

## Test

| Field | Value |
|---|---|
| Test id | cart-total |
| Runner | vitest 5.1.2 |
| File | test/cart.test.ts |
| Name | cart &gt; applies a 10% discount to the whole cart |
| Requirements | Node.js &gt;=20, vitest 5.x |

## Observed failure

- Error type: AssertionError
- Message: expected 94 to be 90 // Object.is equality
- Cause: test/cart.test.ts
- Signature: 7466ea30afc227a4

```text
AssertionError: expected 94 to be 90 // Object.is equality
    at <repo>/test/cart.test.ts:15:43
    at file://~/reprorelay/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:1695:35
    at file://~/reprorelay/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:26
    at file://~/reprorelay/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3402:20
    at new Promise (<anonymous>)
    at runWithCancel (file://~/reprorelay/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3397:10)
    at file://~/reprorelay/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3381:20
    at new Promise (<anonymous>)
    at runWithTimeout (file://~/reprorelay/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3339:10)
    at file://~/reprorelay/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3989:64
```

## Discarded attempts

- Rounded each line before summing; total still 94
- Applied the discount after tax; the test has no tax, total still 94

## Captured state

- Captured: 2026-12-15T08:09:26.320Z with reprorelay 0.1.0
- Runtime: Node.js v22.23.5 on linux/x64
- Git: not a Git repository
- Dependencies: package.json a0f5ccc914b4
- File src/cart.ts: 9c75aea4f5ca
- File test/cart.test.ts: ed415acede30

<sub>Case cart-total-7466ea30afc227a4 · schema reprorelay.case/v1</sub>
