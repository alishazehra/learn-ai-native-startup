export type TenantContext = {
  companyId: string; // from verified caller token stub
  userId: string;
  role: "owner" | "accountant" | "reviewer";
  tokenId: string;
};

export type Money = { amount: string; currency: "PKR" }; // exact decimal string, no float

export function moneyPkr(amount: string | number): Money {
  const s = String(amount);
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error(`invalid_money:${s}`);
  // normalize to 2dp string without float math
  const [i, d = ""] = s.split(".");
  return { amount: `${i}.${(d + "00").slice(0, 2)}`, currency: "PKR" };
}

function cents(m: Money): bigint {
  const [i = "0", d = "00"] = m.amount.split(".");
  return BigInt(i) * 100n + BigInt((d + "00").slice(0, 2));
}
export function moneyGt(a: Money, b: Money): boolean {
  if (a.currency !== b.currency) throw new Error("currency_mismatch");
  return cents(a) > cents(b);
}

export type DecisionRecord = {
  id: string;
  at: string;
  companyId: string;
  actorUserId: string;
  action: string;
  outcome: "allowed" | "refused";
  reason: string;
  ruleRefs: Array<{ rule_document: string; version: string }>;
  evidence: Record<string, unknown>;
};

export type IntentRecord = {
  id: string;
  at: string;
  companyId: string;
  action: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: "intent" | "committed" | "outcome_unknown";
};

export type DoorResult<T> =
  | { ok: true; decision: DecisionRecord; intent?: IntentRecord; value: T }
  | { ok: false; decision: DecisionRecord; intent?: IntentRecord; error: { code: string; message: string; outcome?: "OUTCOME_UNKNOWN" } };

export type PostEntryInput = {
  tenant: TenantContext;
  entryId: string;
  amount: Money;
  idempotencyKey: string;
  approvalId?: string;
  approvedBy?: string;
};

export type RecordExpenseInput = {
  tenant: TenantContext;
  messageText: string;
  receiptRef?: string;
  amount?: Money;
  idempotencyKey: string;
};

export type DsorPort = {
  recordDecision(d: DecisionRecord): Promise<void>;
  recordIntent(i: IntentRecord): Promise<void>;
  markIntent(id: string, status: IntentRecord["status"]): Promise<void>;
  getIntentByKey(companyId: string, idempotencyKey: string): Promise<IntentRecord | null>;
  getEntry(companyId: string, entryId: string): Promise<any | null>;
  saveDraftExpense(companyId: string, draft: any): Promise<void>;
  postEntry(input: PostEntryInput): Promise<{ posted: boolean; entryId: string; outcome: "posted" | "OUTCOME_UNKNOWN" }>;
  listTransactions(companyId: string, shopId: string, month?: string): Promise<any[]>;
};

