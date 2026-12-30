import { defineTool } from "@earendil-works/pi-durable";
import { defineLedgerTool } from "./types";

export function makeAskOwnerTool() {
  return defineLedgerTool({
    name: "ask_owner",
    description: "Ask owner for missing/unclear info. Records a pending question (no posting).",
    annotation: "draft",
    rolesAllowed: ["owner","accountant","system"],
    tool: defineTool({
      name: "ask_owner",
      description: "Ask owner for missing/unclear info; record pending question. No posting.",
      parameters: { type:"object", properties:{ question:{type:"string"}, shop_id:{type:"string"}, context_ref:{type:"string"} }, required:["question","shop_id"], additionalProperties:false } as const,
      replay: "safe",
      execute: async (args: any) => {
        const result = { ok:true, status:"pending", askedOwner:true, question: args.question, shop_id: args.shop_id, context_ref: args.context_ref ?? null };
        return { output:[{type:"text" as const, text: JSON.stringify(result)}], structuredOutput: result as any, details: result as any };
      },
    }),
  });
}
