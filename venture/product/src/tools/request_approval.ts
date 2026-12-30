import { defineTool } from "@earendil-works/pi-durable";
import type { DoorDeps } from "../dsor/port";
import { signApprovalLink } from "../dsor/approval";
import { moneyPkr } from "../dsor/types";
import { defineLedgerTool } from "./types";

export function makeRequestApprovalTool(deps: DoorDeps, callerToken: string, secret: string) {
  return defineLedgerTool({
    name: "request_approval",
    description: "Request reviewer approval via signed expiring link. Waits with no code running (Pi Durable sleep/signal park).",
    annotation: "draft",
    rolesAllowed: ["owner", "accountant"],
    tool: defineTool({
      name: "request_approval",
      description: "Request reviewer approval via signed expiring link. Parks using Pi Durable sleep+signals until approval or expiry.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["post_entries","close_month"] },
          amount_pkr: { anyOf: [{ type: "number" }, { type: "string" }] },
          reviewer_role: { type: "string", enum: ["accountant","owner"] },
          expires_in_minutes: { type: "number" },
          idempotency_key: { type: "string" },
        },
        required: ["action","amount_pkr","reviewer_role","expires_in_minutes","idempotency_key"],
        additionalProperties: false,
      } as const,
      replay: "safe",
      execute: async (args: any, api: any, context: any) => {
        // Exact Pi Durable APIs used (from installed README/types): api.memo(key,value,context); park return {kind:"sleep", signals?, until?, checkpoint?}
        const idempotencyKey = await api.memo(`request_approval.idem:${args.idempotency_key}`, args.idempotency_key, context);
        const existing = await deps.port.getIntentByKey((await deps.verifyCallerToken(callerToken))!.companyId, idempotencyKey);
        // simplified: create approval record
        const tenant = await deps.verifyCallerToken(callerToken);
        if (!tenant) throw new Error("unauthorized_caller");
        const approvalId = await api.memo(`approval.id:${idempotencyKey}`, `apr-${idempotencyKey}`, context);
        const expiresAt = new Date(Date.now() + Number(args.expires_in_minutes) * 60_000).toISOString();
        const payload = { approvalId, companyId: tenant.companyId, action: args.action, expiresAt, nonce: idempotencyKey };
        const link = await signApprovalLink(payload, secret);
        const amount = moneyPkr(args.amount_pkr);
        await deps.port.saveApproval({ id: approvalId, companyId: tenant.companyId, action: args.action, amountPkr: amount.amount, status: "pending", tokenHash: "hmac", expiresAt });
        // Park/wait: no code runs while waiting. Survives kill because Pi Durable persists park checkpoint and resumes on signal/wake.
        // Exact documented mechanism: return { kind:"sleep", signals?, until?, checkpoint? } (README "Tools that park"; api.memo shown above).
        return { kind: "sleep", checkpoint: { approvalId, companyId: tenant.companyId, link, expiresAt }, until: Date.parse(expiresAt) };
      },
    }),
  });
}
