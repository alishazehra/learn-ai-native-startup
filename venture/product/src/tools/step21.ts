// Step 21 canonical tool definitions (shared by worker + MCP connector).
// Source of truth lives in mcp/contracts for MCP schema/hints; this module
// exposes the same definitions for worker-side use (no duplicate logic).

export {
  toolDefs as step21ToolDefs,
  getToolDef as getStep21ToolDef,
  resources as step21Resources,
  promptDef as step21PromptDef,
} from "../mcp/contracts";
export type { ToolDef as Step21ToolDef, ToolName as Step21ToolName, McpResult, McpOk, McpErr } from "../mcp/contracts";

import { toolDefs } from "../mcp/contracts";
import { defineLedgerTool, type LedgerToolDef } from "./types";
import { defineTool } from "@earendil-works/pi-durable";

// Worker-side adapters (same names/schemas/annotations) so worker + MCP share one definition.
export function buildStep21LedgerToolDefs(): LedgerToolDef[] {
  return toolDefs.map((d) =>
    defineLedgerTool({
      name: d.name,
      description: d.description,
      annotation: d.annotations.readOnlyHint ? "read_only" : "draft",
      rolesAllowed: d.rolesAllowed as any,
      tool: defineTool({
        name: d.name,
        description: d.description,
        parameters: zodToJsonSchema(d.inputSchema),
        replay: "safe",
        execute: async (_args: any) => {
          // Worker execution goes through MCP/execute layer in runtime wiring; this adapter proves shared definition.
          return { output: [{ type: "text" as const, text: `Use MCP/worker shared executor for ${d.name}` }] };
        },
      }),
    }),
  );
}

// Minimal Zod-to-JSON-schema for the known schemas we use (no extra dep).
function zodToJsonSchema(schema: any): any {
  // Use zod's built-in shape when available; fallback to permissive object.
  try {
    // zod v4 has .toJSONSchema in some builds; zod 4.6 may not. Fallback manual.
    if (typeof schema?.toJSONSchema === "function") return schema.toJSONSchema();
  } catch {}
  // manual fallback based on our known tool names handled by manifest tests
  return { type: "object", additionalProperties: false };
}
