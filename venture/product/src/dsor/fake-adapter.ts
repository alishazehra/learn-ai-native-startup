import type { DsorPort } from "./port";
import type { DecisionRecord, IntentRecord, Money } from "./types";

export class FakeDsorAdapter implements DsorPort {
  decisions: DecisionRecord[] = [];
  intents: IntentRecord[] = [];
  drafts = new Map<string, any>();
  posts: Array<{ companyId: string; entryId: string; amount: Money; idempotencyKey: string }> = [];
  postedKeys = new Set<string>();
  failNextPost: "OUTCOME_UNKNOWN" | null = null;
  approvals = new Map<string, any>();

  async recordDecision(d: DecisionRecord): Promise<void> { this.decisions.push(d); }
  async recordIntent(i: IntentRecord): Promise<void> { this.intents.push(i); }
  async markIntent(companyId: string, id: string, status: IntentRecord["status"]): Promise<void> {
    const it = this.intents.find((x) => x.companyId === companyId && x.id === id);
    if (it) it.status = status;
  }
  async getIntentByKey(companyId: string, idempotencyKey: string): Promise<IntentRecord | null> {
    return this.intents.find((x) => x.companyId === companyId && x.idempotencyKey === idempotencyKey) ?? null;
  }
  async saveDraftExpense(companyId: string, draft: any): Promise<void> {
    this.drafts.set(`${companyId}:${draft.entryId}`, { ...draft, companyId });
  }
  async getDraft(companyId: string, entryId: string): Promise<any | null> {
    return this.drafts.get(`${companyId}:${entryId}`) ?? null;
  }
  async postEntry(companyId: string, entryId: string, amount: Money, idempotencyKey: string): Promise<{ posted: boolean; outcome: "posted" | "OUTCOME_UNKNOWN" }> {
    const key = `${companyId}:${idempotencyKey}`;
    if (this.postedKeys.has(key)) return { posted: false, outcome: "posted" }; // idempotent replay
    if (this.failNextPost === "OUTCOME_UNKNOWN") {
      this.failNextPost = null;
      // intent was recorded before call; outcome unknown
      return { posted: false, outcome: "OUTCOME_UNKNOWN" };
    }
    this.postedKeys.add(key);
    this.posts.push({ companyId, entryId, amount, idempotencyKey });
    return { posted: true, outcome: "posted" };
  }
  async listTransactions(companyId: string, shopId: string, month?: string): Promise<any[]> {
    // minimal: return posted entries for company only
    return this.posts
      .filter((p) => p.companyId === companyId)
      .map((p) => ({ entryId: p.entryId, amount: p.amount, shopId, month: month ?? null }));
  }

  async saveApproval(a: any): Promise<void> { this.approvals.set(`${a.companyId}:${a.id}`, a); }
  async getApproval(companyId: string, approvalId: string): Promise<any | null> { return this.approvals.get(`${companyId}:${approvalId}`) ?? null; }
  async setApprovalStatus(companyId: string, approvalId: string, status: any, usedAt?: string): Promise<void> { const a = this.approvals.get(`${companyId}:${approvalId}`); if (a) { a.status = status; if (usedAt) a.usedAt = usedAt; } }
}
