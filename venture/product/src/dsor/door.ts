import { moneyGt, moneyPkr, type DoorResult, type IntentRecord, type Money, type TenantContext } from "./types";
import type { DsorPort } from "./port";
import { ruleRef } from "../ksor/admitted";

export type DoorDeps = {
  port: DsorPort;
  now: () => string;
  id: () => string;
  verifyCallerToken: (token: string) => Promise<TenantContext | null>; // verified caller token stub
};

const APPROVAL_THRESHOLD_PKR = moneyPkr("25000.00");

function decisionBase(deps: DoorDeps, tenant: TenantContext, action: string) {
  return { id: deps.id(), at: deps.now(), companyId: tenant.companyId, actorUserId: tenant.userId, action };
}

export async function verifyTenant(deps: DoorDeps, callerToken: string): Promise<TenantContext> {
  const tenant = await deps.verifyCallerToken(callerToken);
  if (!tenant) throw new Error("unauthorized_caller");
  return tenant; // company comes from verified caller token, never tool input
}

export async function recordExpenseDraftDoor(deps: DoorDeps, input: {
  callerToken: string;
  messageText: string;
  receiptRef?: string;
  amount?: string | number;
  currency?: string;
  idempotencyKey: string;
}): Promise<DoorResult<{ entryId: string; status: "pending" | "draft" }>> {
  const tenant = await verifyTenant(deps, input.callerToken);
  const action = "record_expense";
  const amount = input.amount !== undefined ? moneyPkr(input.amount) : undefined;
  const receiptMissingOrUnreadable = !input.receiptRef || input.receiptRef.includes("unreadable") || input.receiptRef.includes("missing");
  const unclear = receiptMissingOrUnreadable || input.amount === undefined || /maybe|something|unclear/i.test(input.messageText);
  const rule = unclear ? ruleRef("rules/18-missing-bill-mark-unclear.md") : ruleRef("rules/02-cash-sale-record.md");
  // decision before answer
  const decision = { ...decisionBase(deps, tenant, action), outcome: "allowed" as const, reason: unclear ? "missing_or_unclear_receipt_pending" : "draft_recorded", ruleRefs: [{ rule_document: rule.rule_document, version: rule.version }], evidence: { receiptRef: input.receiptRef ?? null, messageText: input.messageText } };
  await deps.port.recordDecision(decision);
  const existing = await deps.port.getIntentByKey(tenant.companyId, input.idempotencyKey);
  if (existing) {
    return { ok: true, decision, intent: existing, value: { entryId: String(existing.payload.entryId), status: (existing.payload.status as any) ?? "pending" } };
  }
  const entryId = deps.id();
  const intent: IntentRecord = { id: deps.id(), at: deps.now(), companyId: tenant.companyId, action, idempotencyKey: input.idempotencyKey, payload: { entryId, amount: amount ?? null, receiptRef: input.receiptRef ?? null, status: unclear ? "pending" : "draft" }, status: "intent" };
  await deps.port.recordIntent(intent);
  await deps.port.saveDraftExpense(tenant.companyId, { entryId, companyId: tenant.companyId, messageText: input.messageText, receiptRef: input.receiptRef ?? null, amount: amount ?? null, status: unclear ? "pending" : "draft" });
  await deps.port.markIntent(tenant.companyId, intent.id, "committed");
  return { ok: true, decision, intent: { ...intent, status: "committed" }, value: { entryId, status: unclear ? "pending" : "draft" } };
}

export async function postEntriesDoor(deps: DoorDeps, input: {
  callerToken: string;
  entryIds: string[];
  amount: string | number;
  currency?: string;
  idempotencyKey: string;
  approvalId?: string;
  approvedBy?: string;
}): Promise<DoorResult<{ posted: boolean; outcome: "posted" | "OUTCOME_UNKNOWN" | "waiting_approval" }>> {
  const tenant = await verifyTenant(deps, input.callerToken);
  const action = "post_entries";
  const amount = moneyPkr(input.amount);
  const existing = await deps.port.getIntentByKey(tenant.companyId, input.idempotencyKey);
  if (existing && existing.status === "committed") {
    const decision = { ...decisionBase(deps, tenant, action), outcome: "allowed" as const, reason: "idempotent_replay", ruleRefs: [{ rule_document: ruleRef("rules/04-duplicate-bill.md").rule_document, version: ruleRef("rules/04-duplicate-bill.md").version }], evidence: { idempotencyKey: input.idempotencyKey } };
    await deps.port.recordDecision(decision);
    return { ok: true, decision, intent: existing, value: { posted: false, outcome: "posted" } };
  }
  // authority/approval rule (rechecked in code)
  if (moneyGt(amount, APPROVAL_THRESHOLD_PKR)) {
    const approved = input.approvalId ? await deps.port.getApproval(tenant.companyId, input.approvalId) : null;
    const approvalOk = approved && approved.status === "approved" && approved.action === "post_entries";
    if (!approvalOk) {
      const decision = { ...decisionBase(deps, tenant, action), outcome: "refused" as const, reason: "approval_required_above_25000_pkr", ruleRefs: [{ rule_document: ruleRef("rules/20-never-post-unclear-item.md").rule_document, version: ruleRef("rules/20-never-post-unclear-item.md").version }], evidence: { amount: amount.amount, threshold: APPROVAL_THRESHOLD_PKR.amount, approvalId: input.approvalId ?? null } };
      await deps.port.recordDecision(decision); // decision before answer (refusal included)
      return { ok: false, decision, error: { code: "approval_required", message: "Posting above Rs 25,000 requires reviewer approval. Waiting for approval." } };
    }
  }
  const decision = { ...decisionBase(deps, tenant, action), outcome: "allowed" as const, reason: "post_allowed", ruleRefs: [{ rule_document: ruleRef("rules/04-duplicate-bill.md").rule_document, version: ruleRef("rules/04-duplicate-bill.md").version }], evidence: { amount: amount.amount, entryIds: input.entryIds, approvalId: input.approvalId ?? null } };
  await deps.port.recordDecision(decision); // decision before answer
  const intent: IntentRecord = existing ?? { id: deps.id(), at: deps.now(), companyId: tenant.companyId, action, idempotencyKey: input.idempotencyKey, payload: { entryIds: input.entryIds, amount }, status: "intent" };
  if (!existing) await deps.port.recordIntent(intent); // intent before side effect
  const result = await deps.port.postEntry(tenant.companyId, input.entryIds[0] ?? "unknown", amount, input.idempotencyKey);
  if (result.outcome === "OUTCOME_UNKNOWN") {
    await deps.port.markIntent(tenant.companyId, intent.id, "outcome_unknown");
    return { ok: false, decision, intent: { ...intent, status: "outcome_unknown" }, error: { code: "outcome_unknown", message: "Posting outcome unknown; do not retry blindly.", outcome: "OUTCOME_UNKNOWN" } };
  }
  await deps.port.markIntent(tenant.companyId, intent.id, "committed");
  return { ok: true, decision, intent: { ...intent, status: "committed" }, value: { posted: result.posted, outcome: "posted" } };
}


