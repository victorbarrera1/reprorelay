#!/usr/bin/env node
import { parseArgs } from "node:util";
import { startStdioServer } from "./mcp-server.js";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: { root: { type: "string" }, help: { type: "boolean", short: "h" } },
  allowPositionals: false,
  strict: true,
});

if (values.help) {
  process.stderr.write("Usage: reprorelay-mcp [--root <dir>]\nStarts the ReproRelay MCP server on stdio. Tools: capture, replay.\n");
} else {
  startStdioServer({ root: values.root ?? process.cwd() }).catch((err: unknown) => {
    process.stderr.write(`[reprorelay] failed to start: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
}
