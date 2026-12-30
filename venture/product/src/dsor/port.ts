import type { DecisionRecord, IntentRecord, Money, TenantContext } from "./types";

export type ApprovalRecord = { id: string; companyId: string; action: string; amountPkr: string; status: "pending"|"approved"|"rejected"|"expired"; tokenHash: string; expiresAt: string; usedAt?: string };

export interface DsorPort {
  recordDecision(d: DecisionRecord): Promise<void>;
  recordIntent(i: IntentRecord): Promise<void>;
  markIntent(companyId: string, id: string, status: IntentRecord["status"]): Promise<void>;
  getIntentByKey(companyId: string, idempotencyKey: string): Promise<IntentRecord | null>;
  saveDraftExpense(companyId: string, draft: any): Promise<void>;
  getDraft(companyId: string, entryId: string): Promise<any | null>;
  postEntry(companyId: string, entryId: string, amount: Money, idempotencyKey: string): Promise<{ posted: boolean; outcome: "posted" | "OUTCOME_UNKNOWN" }>;
  listTransactions(companyId: string, shopId: string, month?: string): Promise<any[]>;
  saveApproval(a: ApprovalRecord): Promise<void>;
  getApproval(companyId: string, approvalId: string): Promise<ApprovalRecord | null>;
  setApprovalStatus(companyId: string, approvalId: string, status: ApprovalRecord["status"], usedAt?: string): Promise<void>;
}

export type DoorDeps = {
  port: DsorPort;
  now: () => string;
  id: () => string;
  verifyCallerToken: (token: string) => Promise<TenantContext | null>; // stub
};

