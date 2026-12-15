import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, describe, expect, it } from "vitest";
import { cartSession, cleanupSessions, projectRoot } from "../helpers/workspace.js";

afterAll(() => cleanupSessions());

describe("MCP server through `reprorelay mcp`", () => {
  it("initialises over stdio, lists tools and validates arguments", async () => {
    const repo = cartSession("mcp");
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [path.join(projectRoot, "dist", "cli.js"), "mcp", "--root", path.dirname(repo)],
      stderr: "pipe",
    });
    let stderr = "";
    transport.stderr?.on("data", (d: Buffer) => (stderr += d.toString()));
    const client = new Client({ name: "reprorelay-test", version: "0.0.0" });
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual(["capture", "replay"]);
      const capture = tools.find((t) => t.name === "capture");
      expect(capture?.inputSchema.required).toEqual(["test"]);

      const both = await client.callTool({ name: "replay", arguments: { repo: "cart" } });
      expect(both.isError).toBe(true);

      const notAllowed = await client.callTool({ name: "capture", arguments: { repo: "cart", test: "drop-db" } });
      expect(notAllowed.isError).toBe(true);
      expect((notAllowed.structuredContent as { error: { code: string } }).error.code).toBe("TEST_NOT_ALLOWED");

      const ok = await client.callTool({ name: "capture", arguments: { repo: "cart", test: "cart-total" } });
      expect((ok.structuredContent as { status: string }).status).toBe("captured");
      // Logs go to stderr so stdout stays reserved for the protocol.
      expect(stderr).toContain("ready on stdio");
    } finally {
      await client.close();
    }
  });
});
