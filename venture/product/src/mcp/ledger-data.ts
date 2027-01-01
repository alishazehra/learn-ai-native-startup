import type { Role } from "../tenant/types";

export type LedgerEntry = {
  entry_id: string;
  companyId: string;
  date: string; // YYYY-MM-DD
  amount_pkr: string; // exact decimal string
  currency: "PKR";
  category: "supplies" | "rent" | "utilities" | "transport" | "packaging" | "salary_wages" | "bank_charges" | "other_business";
  supplier?: string;
  description: string;
  source: string;
  payroll?: boolean;
};

export type CloseRecord = {
  companyId: string;
  month: string; // YYYY-MM
  status: "not_started" | "in_progress" | "blocked" | "ready_for_review" | "closed" | "approved";
  submitted_by: string; // userId who prepared/submitted close
  approved_by?: string;
  approved_at?: string;
  updated_at: string;
};

export type Question = {
  question_id: string;
  companyId: string;
  month: string;
  status: "open" | "answered";
  prompt: string;
  created_at: string;
  created_by_role: Role;
  answer?: { text: string; answered_at: string; answered_by_role: Role };
};

export type ExceptionItem = {
  exception_id: string;
  companyId: string;
  month: string;
  severity: "low" | "medium" | "high";
  kind: string;
  summary: string;
  related_entry_ids: string[];
  detected_at: string;
  status: "open" | "resolved";
};

export type ExpenseDraft = {
  expense_id: string;
  companyId: string;
  status: "draft" | "pending_approval";
  month: string;
  amount_pkr: string;
  currency: "PKR";
  category: LedgerEntry["category"];
  merchant?: string;
  note?: string;
  expense_date: string;
  receipt_ref?: string;
  receipt_attached: boolean;
  recorded_by_user: string;
  recorded_by_role: Role;
  created_at: string;
  idempotency_key: string;
};

export type CompanyRecord = { companyId: string; name: string };

export type McpState = {
  companies: CompanyRecord[];
  entries: LedgerEntry[];
  closes: CloseRecord[];
  questions: Question[];
  exceptions: ExceptionItem[];
  expenses: ExpenseDraft[];
  approvals: { companyId: string; month: string; approved_by: string; approved_at: string; idempotency_key: string; note?: string }[];
  idempotency: Record<string, { tool: string; companyId: string; userId: string; fingerprint: string; result: any }>;
};

export function makeMcpState(): McpState {
  return {
    companies: [
      { companyId: "company-a", name: "Demo Traders" },
      { companyId: "company-b", name: "Other Co" },
    ],
    entries: [
      // Company A (made-up) - supplies total 4250.00 (2 entries) for 2026-10
      { entry_id: "a-sup-1", companyId: "company-a", date: "2026-10-03", amount_pkr: "2000.00", currency: "PKR", category: "supplies", supplier: "Metro Flour", description: "Flour purchase", source: "bank" },
      { entry_id: "a-sup-2", companyId: "company-a", date: "2026-10-15", amount_pkr: "2250.00", currency: "PKR", category: "supplies", supplier: "Metro Flour", description: "Flour purchase 2", source: "bank" },
      // Payroll (owner-only detail) total 80000.00
      { entry_id: "a-pay-1", companyId: "company-a", date: "2026-10-28", amount_pkr: "80000.00", currency: "PKR", category: "salary_wages", supplier: "Payroll", description: "Staff salary payroll-line October", source: "payroll", payroll: true },
      // Company B (made-up) - must never leak
      { entry_id: "b-sup-1", companyId: "company-b", date: "2026-10-05", amount_pkr: "9900.00", currency: "PKR", category: "supplies", supplier: "Other Supplier", description: "B-only supplies", source: "bank" },
      { entry_id: "b-pay-1", companyId: "company-b", date: "2026-10-28", amount_pkr: "50000.00", currency: "PKR", category: "salary_wages", supplier: "Payroll", description: "B payroll-line", source: "payroll", payroll: true },
    ],
    closes: [
      // submitted_by is who prepared/submitted the close (maker-checker)
      { companyId: "company-a", month: "2026-10", status: "blocked", submitted_by: "user-a-owner", updated_at: "2026-10-31T00:00:00Z" },
      { companyId: "company-a", month: "2026-11", status: "ready_for_review", submitted_by: "user-a-reviewer", updated_at: "2026-11-30T00:00:00Z" },
      { companyId: "company-b", month: "2026-10", status: "ready_for_review", submitted_by: "user-b-owner", updated_at: "2026-10-31T00:00:00Z" },
    ],
    questions: [
      { question_id: "q-a-1", companyId: "company-a", month: "2026-10", status: "open", prompt: "Confirm supplier invoice for flour purchase?", created_at: "2026-10-20T00:00:00Z", created_by_role: "owner" },
      { question_id: "q-a-2", companyId: "company-a", month: "2026-10", status: "open", prompt: "Was delivery charge included?", created_at: "2026-10-21T00:00:00Z", created_by_role: "owner" },
      { question_id: "q-b-1", companyId: "company-b", month: "2026-10", status: "open", prompt: "B-only question", created_at: "2026-10-20T00:00:00Z", created_by_role: "owner" },
    ],
    exceptions: [
      { exception_id: "ex-a-1", companyId: "company-a", month: "2026-10", severity: "high", kind: "bank_unmatched", summary: "Bank line unmatched", related_entry_ids: [], detected_at: "2026-10-29T00:00:00Z", status: "open" },
      { exception_id: "ex-b-1", companyId: "company-b", month: "2026-10", severity: "low", kind: "misc", summary: "B-only exception", related_entry_ids: ["b-sup-1"], detected_at: "2026-10-29T00:00:00Z", status: "open" },
    ],
    expenses: [],
    approvals: [],
    idempotency: {},
  };
}

export function decimalSum(values: string[]): string {
  // exact decimal sum in minor units (2 dp) to avoid float
  let totalMinor = 0n;
  for (const v of values) {
    const m = v.match(/^(\d+)(?:\.(\d{1,2}))?$/);
    if (!m) throw new Error(`invalid_decimal:${v}`);
    const whole = BigInt(m[1] ?? "0");
    const frac = (m[2] ?? "").padEnd(2, "0").slice(0, 2);
    totalMinor += whole * 100n + BigInt(frac);
  }
  const sign = totalMinor < 0n ? "-" : "";
  const abs = totalMinor < 0n ? -totalMinor : totalMinor;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");
  return `${sign}${whole.toString()}.${frac}`;
}
