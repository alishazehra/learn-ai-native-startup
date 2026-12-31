import { defineTool } from "@earendil-works/pi-durable";
import { recordExpenseDraftDoor } from "../dsor/door";
import type { DoorDeps } from "../dsor/port";
import { defineLedgerTool } from "./types";
import { getStep21ToolDef } from "./step21";

const canonical = getStep21ToolDef("record_expense");

export function makeRecordExpenseTool(deps: DoorDeps, callerToken: string) {
  return defineLedgerTool({
    name: canonical?.name ?? "record_expense",
    description: canonical?.description ?? "Record expense from message+receipt through DSoR door. Draft/pending only; no post. Idempotency key memoized before side effect.",
    annotation: "draft",
    rolesAllowed: ["owner", "reviewer"],
    tool: defineTool({
      name: "record_expense",
      description: "Record expense from message + receipt evidence through DSoR door. Creates draft/pending record; unreadable/missing receipt => pending. No posting.",
      parameters: {
        type: "object",
        properties: {
          message_text: { type: "string" },
          receipt_ref: { type: "string" },
          amount: { anyOf: [{ type: "number" }, { type: "string" }] },
          currency: { type: "string" },
          idempotency_key: { type: "string" },
        },
        required: ["message_text", "idempotency_key"],
        additionalProperties: false,
      } as const,
      replay: "safe",
      execute: async (args: any, api: any, context: any) => {
        // save idempotency key with api.memo() before outside call (Pi Durable README)
        const idempotencyKey = await api.memo(`record_expense.idem:${args.idempotency_key}`, args.idempotency_key, context);
        const result = await recordExpenseDraftDoor(deps, {
          callerToken,
          messageText: args.message_text,
          receiptRef: args.receipt_ref,
          amount: args.amount,
          currency: args.currency,
          idempotencyKey,
        });
        return { output: [{ type: "text" as const, text: JSON.stringify(result) }], structuredOutput: result as any, isError: !result.ok, details: result as any };
      },
    }),
  });
}
