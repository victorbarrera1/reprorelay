import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { renderCard } from "./card.js";
import { parseCase, readCaseFile, type ReproCase } from "./case.js";
import { capture, replay, VERDICTS, type Verdict } from "./engine.js";
import { ReproRelayError } from "./errors.js";
import { resolveInside } from "./paths.js";
import { TOOL_NAME, TOOL_VERSION } from "./version.js";

export interface McpOptions {
  /** Every repository and file the tools touch must be inside this directory. */
  root: string;
  log?: (message: string) => void;
}

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(summary: string, data: Record<string, unknown>): ToolResult {
  return {
    content: [
      { type: "text", text: summary },
      { type: "text", text: JSON.stringify(data, null, 2) },
    ],
    structuredContent: data,
  };
}

function fail(err: unknown): ToolResult {
  const e = err instanceof ReproRelayError ? err : new ReproRelayError("INTERNAL", err instanceof Error ? err.message : String(err));
  const data = { error: { code: e.code, message: e.message, details: e.details } };
  return { content: [{ type: "text", text: `${e.code}: ${e.message}${e.details.length ? "\n" + e.details.join("\n") : ""}` }], structuredContent: data, isError: true };
}

export function createMcpServer(options: McpOptions): McpServer {
  const root = path.resolve(options.root);
  const log = options.log ?? ((m: string) => process.stderr.write(`[reprorelay] ${m}\n`));
  const server = new McpServer({ name: TOOL_NAME, version: TOOL_VERSION });

  server.registerTool(
    "capture",
    {
      title: "Capture a failing test",
      description:
        "Run one test listed in the repository's reprorelay.config.json and, if it fails, produce a portable case (goal, test id, Git revision, dependency and file fingerprints, expected result, normalised error signature, discarded attempts). Personal paths and secrets are removed. Optionally writes case.json and a Markdown card inside the repository.",
      inputSchema: {
        test: z.string().min(1).max(64).describe("Test id from reprorelay.config.json"),
        repo: z.string().max(500).optional().describe("Repository directory, relative to the server root (default: the root)"),
        out: z.string().max(300).optional().describe("Where to write case.json, relative to the repository; a .md card is written next to it"),
        goal: z.string().max(500).optional().describe("What the receiving agent should achieve"),
        attempts: z.array(z.string().max(500)).max(20).optional().describe("Approaches already tried and discarded"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        const repo = resolveInside(root, args.repo ?? ".", "repo");
        log(`capture ${args.test} in ${path.relative(root, repo) || "."}`);
        const result = await capture({
          repo,
          test: args.test,
          ...(args.goal !== undefined && { goal: args.goal }),
          ...(args.attempts !== undefined && { attempts: args.attempts }),
        });
        const files: Record<string, string> = {};
        if (result.case && args.out) {
          if (!/\.json$/i.test(args.out)) throw new ReproRelayError("USAGE", "out must end in .json");
          const out = resolveInside(repo, args.out, "out");
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, JSON.stringify(result.case, null, 2) + "\n");
          const card = out.replace(/\.json$/i, ".md");
          fs.writeFileSync(card, renderCard(result.case, { caseFileName: path.basename(out) }));
          files.json = path.relative(root, out).split(path.sep).join("/");
          files.card = path.relative(root, card).split(path.sep).join("/");
        }
        return ok(`${result.status}: ${result.reason}`, { ...result, files });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "replay",
    {
      title: "Replay a handed-off failure",
      description:
        "Check whether a captured failure still happens. Validates the case (cases can never carry commands), resolves its test id in the local reprorelay.config.json, runs that test in a new process and returns a verdict: reproduced, different-failure, fixed, inconclusive or incompatible. Environment and file changes are reported separately from the verdict.",
      inputSchema: {
        casePath: z.string().max(500).optional().describe("Path to case.json, relative to the server root"),
        case: z.record(z.string(), z.unknown()).optional().describe("The case object itself, instead of casePath"),
        repo: z.string().max(500).optional().describe("Repository directory, relative to the server root (default: the root)"),
        expect: z.enum(VERDICTS as [Verdict, ...Verdict[]]).optional().describe("Optional verdict you expect; the result says whether it matched"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        if ((args.casePath === undefined) === (args.case === undefined)) {
          throw new ReproRelayError("USAGE", "Pass exactly one of casePath or case.");
        }
        const repo = resolveInside(root, args.repo ?? ".", "repo");
        const caseData: ReproCase =
          args.casePath !== undefined ? readCaseFile(resolveInside(root, args.casePath, "casePath")) : parseCase(args.case);
        log(`replay ${caseData.test.id} in ${path.relative(root, repo) || "."}`);
        const result = await replay({ repo, caseData });
        const data: Record<string, unknown> = { ...result };
        if (args.expect) {
          data.expected = args.expect;
          data.matched = result.verdict === args.expect;
        }
        return ok(`${result.verdict}: ${result.reason}${result.explanation.length ? " " + result.explanation.join(" ") : ""}`, data);
      } catch (err) {
        return fail(err);
      }
    },
  );

  return server;
}

export async function startStdioServer(options: McpOptions): Promise<void> {
  const server = createMcpServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(`[reprorelay] MCP server ${TOOL_VERSION} ready on stdio (root: ${path.resolve(options.root)})\n`);
}
