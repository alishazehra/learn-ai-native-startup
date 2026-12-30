import { defineTool } from "@earendil-works/pi-durable";
import { getSuppliesSpend } from "../records";
import { defineLedgerTool } from "./types";

export function makeGetSuppliesSpendTool() {
  return defineLedgerTool({
    name: "get_supplies_spend",
    description: "Read-only lookup of supplies spend for one shop and one month from made-up records. Asking-lookup tool.",
    annotation: "read_only",
    rolesAllowed: ["owner", "accountant", "reviewer", "system"],
    tool: defineTool({
      name: "get_supplies_spend",
      description: "Read-only lookup of supplies spend for one shop and one month from made-up records. Use only for supplies spend questions.",
      parameters: {
        type: "object",
        properties: {
          shop_id: { type: "string", description: "Shop identifier, e.g. shop_1" },
          month: { type: "string", description: "Calendar month as YYYY-MM" },
        },
        required: ["shop_id", "month"],
        additionalProperties: false,
      } as const,
      replay: "safe",
      execute: async (args: any) => {
        const input = args as { shop_id: string; month: string };
        const result = getSuppliesSpend(input.shop_id, input.month);
        return {
          output: [{ type: "text" as const, text: JSON.stringify(result) }],
          structuredOutput: result,
          isError: !result.ok,
          details: result,
        };
      },
    }),
  });
}

