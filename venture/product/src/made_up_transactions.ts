export type MadeUpTransaction = {
  companyId: string;
  shop_id: string;
  record_type: "expense" | "sale" | "bank_line" | "bill" | "udhaar";
  month: string; // YYYY-MM
  date: string;  // YYYY-MM-DD
  amount_pkr: number;
  currency: "PKR";
  description: string;
  category?: string;
  receipt_ref?: string;
  matched?: boolean;
};

// Made-up records only. No real customer data.
export const MADE_UP_TRANSACTIONS: MadeUpTransaction[] = [
  { companyId: "company-a", shop_id: "shop_1", record_type: "expense", month: "2026-11", date: "2026-11-03", amount_pkr: 12500, currency: "PKR", description: "FLOUR MILL SUPPLIES", category: "supplies", receipt_ref: "r-shop1-001" },
  { companyId: "company-a", shop_id: "shop_1", record_type: "expense", month: "2026-10", date: "2026-10-05", amount_pkr: 9800, currency: "PKR", description: "FLOUR MILL SUPPLIES", category: "supplies", receipt_ref: "r-shop1-002" },
  { companyId: "company-a", shop_id: "shop_2", record_type: "expense", month: "2026-11", date: "2026-11-07", amount_pkr: 4300, currency: "PKR", description: "PACKAGING BAGS", category: "packaging", receipt_ref: "r-shop2-001" },
  { companyId: "company-a", shop_id: "shop_2", record_type: "bank_line", month: "2026-11", date: "2026-11-10", amount_pkr: 4300, currency: "PKR", description: "BANK TRANSFER PACKAGING", matched: false },
  { companyId: "company-b", shop_id: "shop_9", record_type: "expense", month: "2026-11", date: "2026-11-02", amount_pkr: 7000, currency: "PKR", description: "OTHER COMPANY RECORD", category: "supplies", receipt_ref: "r-shop9-001" },
];

export function listTransactionsForCompany(input: {
  companyId: string;
  shop_id: string;
  month?: string;
  record_type?: "expense" | "sale" | "bank_line" | "bill" | "udhaar" | "all";
  query?: string;
}) {
  const rows = MADE_UP_TRANSACTIONS.filter((t) => {
    if (t.companyId !== input.companyId) return false;
    if (t.shop_id !== input.shop_id) return false;
    if (input.month && t.month !== input.month) return false;
    if (input.record_type && input.record_type !== "all" && t.record_type !== input.record_type) return false;
    if (input.query) {
      const q = input.query.toLowerCase();
      const hay = `${t.description} ${t.category ?? ""} ${t.record_type}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).map(({ companyId: _companyId, ...rest }) => rest);

  return {
    ok: true as const,
    shop_id: input.shop_id,
    month: input.month ?? null,
    record_type: input.record_type ?? "all",
    count: rows.length,
    transactions: rows,
    source: "made_up_records",
  };
}
