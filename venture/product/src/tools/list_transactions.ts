import { defineTool } from "@earendil-works/pi-durable";
import { listTransactionsForCompany } from "../made_up_transactions";
import { defineLedgerTool } from "./types";

export function makeListTransactionsTool(companyId: string) {
  return defineLedgerTool({
    name: "list_transactions",
    description: "Read-only list/lookup of transactions for the caller's company. Company comes from caller, not tool input.",
    annotation: "read_only",
    rolesAllowed: ["owner", "accountant", "reviewer", "system"],
    tool: defineTool({
      name: "list_transactions",
      description: "Read-only list/lookup of transactions/records for question/close (expenses, sales, bank lines, bills, udhaar). Returns only caller-company records.",
      parameters: {
        type: "object",
        properties: {
          shop_id: { type: "string" },
          month: { type: "string", description: "YYYY-MM" },
          record_type: { type: "string", enum: ["expense", "sale", "bank_line", "bill", "udhaar", "all"] },
          query: { type: "string" },
        },
        required: ["shop_id"],
        additionalProperties: false,
      } as const,
      replay: "safe",
      execute: async (args: any) => {
        const input = args as { shop_id: string; month?: string; record_type?: "expense"|"sale"|"bank_line"|"bill"|"udhaar"|"all"; query?: string };
        const result = listTransactionsForCompany({ companyId, ...input });
        return {
          output: [{ type: "text" as const, text: JSON.stringify(result) }],
          structuredOutput: result,
          details: result,
        };
      },
    }),
  });
}

