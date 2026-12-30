import { defineTool } from "@earendil-works/pi-durable";
import { postEntriesDoor } from "../dsor/door";
import type { DoorDeps } from "../dsor/port";
import { defineLedgerTool } from "./types";

export function makePostEntriesTool(deps: DoorDeps, callerToken: string) {
  return defineLedgerTool({
    name: "post_entries",
    description: "Post approved entries through DSoR door only. Idempotency key memoized before side effect.",
    annotation: "destructive",
    rolesAllowed: ["owner", "accountant"],
    tool: defineTool({
      name: "post_entries",
      description: "Commit/post approved entries through DSoR only. Saves idempotency key before side effect. Refuses when approval required.",
      parameters: {
        type: "object",
        properties: {
          entry_ids: { type: "array", items: { type: "string" } },
          amount: { anyOf: [{ type: "number" }, { type: "string" }] },
          currency: { type: "string" },
          approval_id: { type: "string" },
          idempotency_key: { type: "string" },
        },
        required: ["entry_ids", "amount", "idempotency_key"],
        additionalProperties: false,
      } as const,
      replay: "safe",
      execute: async (args: any, api: any, context: any) => {
        // save idempotency key with api.memo() before outside call (Pi Durable README)
        const idempotencyKey = await api.memo(`post_entries.idem:${args.idempotency_key}`, args.idempotency_key, context);
        const result = await postEntriesDoor(deps, {
          callerToken,
          entryIds: args.entry_ids,
          amount: args.amount,
          currency: args.currency,
          idempotencyKey,
          approvalId: args.approval_id,
        });
        return { output: [{ type: "text" as const, text: JSON.stringify(result) }], structuredOutput: result as any, isError: !result.ok, details: result as any };
      },
    }),
  });
}
