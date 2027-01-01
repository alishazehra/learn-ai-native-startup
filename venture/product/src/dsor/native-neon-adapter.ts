import type { DsorPort } from "./port";
import type { DecisionRecord, IntentRecord, Money } from "./types";

export type SqlFn = any; // neon() sql function

export class NativeNeonDsorAdapter implements DsorPort {
  private sql: SqlFn;
  constructor(sql: SqlFn) { this.sql = sql; }

  private async tx<T>(companyId: string, build: (tx: any) => any[]): Promise<T[]> {
    return await this.sql.transaction((tx: any) => [
      tx`SELECT set_config('app.company_id', ${companyId}, true)`,
      // Ensure legacy companies row exists for this tenant (FK target for decisions/intents). Tenant-scoped only.
      tx`INSERT INTO companies (id, name) VALUES (${companyId}, ${companyId}) ON CONFLICT (id) DO NOTHING`,
      ...build(tx),
    ]);
  }

  async recordDecision(d: DecisionRecord): Promise<void> {
    await this.tx(d.companyId, (tx) => [
      tx`INSERT INTO decisions (id, company_id, actor_user_id, action, outcome, reason, rule_refs_json, evidence_json, created_at) VALUES (${d.id}, ${d.companyId}, ${d.actorUserId}, ${d.action}, ${d.outcome}, ${d.reason}, ${JSON.stringify(d.ruleRefs)}::jsonb, ${JSON.stringify(d.evidence)}::jsonb, ${d.at}::timestamptz)`,
    ]);
  }
  async recordIntent(i: IntentRecord): Promise<void> {
    await this.tx(i.companyId, (tx) => [
      tx`INSERT INTO intents (id, company_id, action, idempotency_key, payload_json, status, created_at) VALUES (${i.id}, ${i.companyId}, ${i.action}, ${i.idempotencyKey}, ${JSON.stringify(i.payload)}::jsonb, ${i.status}, ${i.at}::timestamptz) ON CONFLICT (company_id, idempotency_key) DO NOTHING`,
    ]);
  }
  async markIntent(companyId: string, id: string, status: IntentRecord["status"]): Promise<void> {
    await this.tx(companyId, (tx) => [
      tx`UPDATE intents SET status=${status} WHERE company_id=${companyId} AND id=${id}`,
    ]);
  }
  async getIntentByKey(companyId: string, idempotencyKey: string): Promise<IntentRecord | null> {
    const rows = await this.tx<any>(companyId, (tx) => [
      tx`SELECT * FROM intents WHERE company_id=${companyId} AND idempotency_key=${idempotencyKey} LIMIT 1`,
    ]);
    const r: any = rows[1]?.[0];
    return r ? { id:r.id, at:r.created_at, companyId:r.company_id, action:r.action, idempotencyKey:r.idempotency_key, payload:r.payload_json, status:r.status } : null;
  }
  async saveDraftExpense(companyId: string, draft: any): Promise<void> {
    await this.tx(companyId, (tx) => [
      tx`INSERT INTO entries (id, company_id, status, amount_pkr, currency, created_at) VALUES (${draft.entryId}, ${companyId}, ${draft.status}, ${draft.amount?.amount ?? null}, ${draft.amount?.currency ?? 'PKR'}, now()) ON CONFLICT (company_id, id) DO UPDATE SET status=EXCLUDED.status`,
    ]);
  }
  async getDraft(companyId: string, entryId: string): Promise<any | null> {
    const rows = await this.tx<any>(companyId, (tx) => [
      tx`SELECT * FROM entries WHERE company_id=${companyId} AND id=${entryId} LIMIT 1`,
    ]);
    return (rows as any[])[1]?.[0] ?? null;
  }
  async postEntry(companyId: string, entryId: string, amount: Money, _idempotencyKey: string): Promise<{ posted: boolean; outcome: "posted" | "OUTCOME_UNKNOWN" }> {
    await this.tx(companyId, (tx) => [
      tx`UPDATE entries SET status='posted', amount_pkr=${amount.amount}, currency=${amount.currency} WHERE company_id=${companyId} AND id=${entryId}`,
    ]);
    return { posted: true, outcome: "posted" };
  }
  async listTransactions(companyId: string, shopId: string, month?: string): Promise<any[]> {
    const rows = await this.tx<any>(companyId, (tx) => [
      tx`SELECT * FROM transactions WHERE company_id=${companyId} AND shop_id=${shopId} AND (${month ?? null}::text IS NULL OR month=${month ?? null})`,
    ]);
    return (rows as any[])[1] as any[];
  }
  async saveApproval(a: any): Promise<void> {
    await this.tx(a.companyId, (tx) => [
      tx`INSERT INTO approvals (id, company_id, action, amount_pkr, status, token_hash, expires_at, used_at, created_at) VALUES (${a.id}, ${a.companyId}, ${a.action}, ${a.amountPkr}, ${a.status}, ${a.tokenHash}, ${a.expiresAt}::timestamptz, ${a.usedAt ?? null}::timestamptz, now())`,
    ]);
  }
  async getApproval(companyId: string, approvalId: string): Promise<any | null> {
    const rows = await this.tx<any>(companyId, (tx) => [
      tx`SELECT * FROM approvals WHERE company_id=${companyId} AND id=${approvalId} LIMIT 1`,
    ]);
    return (rows as any[])[1]?.[0] ?? null;
  }
  async setApprovalStatus(companyId: string, approvalId: string, status: any, usedAt?: string): Promise<void> {
    await this.tx(companyId, (tx) => [
      tx`UPDATE approvals SET status=${status}, used_at=${usedAt ?? null}::timestamptz WHERE company_id=${companyId} AND id=${approvalId}`,
    ]);
  }
}
