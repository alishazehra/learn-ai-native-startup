import { describe, expect, it } from "vitest";
import { step21ToolDefs } from "../../src/tools/step21";
import { toolDefs as mcpToolDefs } from "../../src/mcp/contracts";

describe("Step 21 shared tool definitions (worker + MCP)", () => {
  it("MCP uses the same canonical tool definitions as src/tools/step21", () => {
    expect(mcpToolDefs.map((t) => t.name)).toEqual(step21ToolDefs.map((t) => t.name));
    expect(step21ToolDefs.map((t) => t.name)).toEqual([
      "review_open_questions",
      "save_review_draft",
      "load_review_draft",
      "get_close_status",
      "list_open_questions",
      "answer_question",
      "list_exceptions",
      "approve_close",
      "record_expense",
      "ask_books",
      "start_close",
      "get_job_status",
    ]);
    for (let i = 0; i < mcpToolDefs.length; i++) { const a=mcpToolDefs[i]!; const b=step21ToolDefs[i]!;
      expect(a.annotations).toEqual(b.annotations);
      expect(a.rolesAllowed).toEqual(b.rolesAllowed);
      expect(a.description).toBe(b.description);
    }
  });

  it("does not expose get_supplies_spend on MCP (internal legacy only)", () => {
    expect(mcpToolDefs.find((t) => t.name === ("get_supplies_spend" as any))).toBeUndefined();
  });
});
