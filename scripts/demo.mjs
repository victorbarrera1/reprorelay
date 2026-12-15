// 20-second demo: capture a failing test in "terminal A", replay it in "terminal B" (a separate
// copy and a separate process, no shared history), fix the total and replay the same case.
// Exits 0 only when the detector gives the expected verdict both times.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { applyFix, cartCopy, projectRoot, workspace } from "./lib.mjs";

const cli = path.join(projectRoot, "dist", "cli.js");
const ws = workspace("demo");
const started = Date.now();

function terminal(label, cwd, args) {
  console.log(`\n── ${label} ──  $ reprorelay ${args.join(" ")}`);
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
  process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  return r.status;
}

const results = [];
try {
  const sessionA = cartCopy(ws.dir, "terminal-a");
  const sessionB = cartCopy(ws.dir, "terminal-b");
  const handoff = path.join(ws.dir, "handoff", "case.json");

  const captured = terminal("Terminal A · capture", sessionA, [
    "capture", "--test", "cart-total", "--out", handoff,
    "--attempt", "Rounded each line before summing; total still 94",
  ]);
  results.push({ step: "capture", ok: captured === 0 });

  const before = terminal("Terminal B · replay (no chat history)", sessionB, ["replay", handoff, "--expect", "reproduced"]);
  results.push({ step: "replay before fix = reproduced", ok: before === 0 });

  applyFix(sessionB);
  console.log("\n── Terminal B ──  fix src/cart.ts: apply the discount to the whole subtotal");

  const after = terminal("Terminal B · same case after the fix", sessionB, ["replay", handoff, "--expect", "fixed"]);
  results.push({ step: "replay after fix = fixed", ok: after === 0 });
} finally {
  ws.cleanup();
}

const seconds = ((Date.now() - started) / 1000).toFixed(1);
console.log("\nDemo summary");
for (const r of results) console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.step}`);
const allOk = results.length === 3 && results.every((r) => r.ok);
console.log(allOk ? `Demo passed in ${seconds}s` : `Demo failed after ${seconds}s`);
process.exitCode = allOk ? 0 : 1;
