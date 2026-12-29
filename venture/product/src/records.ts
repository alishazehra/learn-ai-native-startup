export type SuppliesSpendRecord = {
  shop_id: string;
  month: string; // YYYY-MM
  supplies_spend_pkr: number;
  currency: "PKR";
};

export const REFERENCE_TODAY = "2026-12-29";
export const REFERENCE_LAST_MONTH = "2026-11";

export const MADE_UP_RECORDS: readonly SuppliesSpendRecord[] = [
  { shop_id: "shop_1", month: "2026-11", supplies_spend_pkr: 12500, currency: "PKR" },
  { shop_id: "shop_1", month: "2026-10", supplies_spend_pkr: 9800, currency: "PKR" },
  { shop_id: "shop_2", month: "2026-11", supplies_spend_pkr: 4300, currency: "PKR" },
  { shop_id: "shop_2", month: "2026-10", supplies_spend_pkr: 5100, currency: "PKR" },
  { shop_id: "shop_3", month: "2026-10", supplies_spend_pkr: 7000, currency: "PKR" },
];

export type SuppliesSpendResult =
  | {
      ok: true;
      shop_id: string;
      month: string;
      supplies_spend_pkr: number;
      currency: "PKR";
      source: "made_up_records";
    }
  | {
      ok: false;
      shop_id: string;
      month: string;
      error: "no_record";
      message: string;
    };

export function getSuppliesSpend(shop_id: string, month: string): SuppliesSpendResult {
  const record = MADE_UP_RECORDS.find((r) => r.shop_id === shop_id && r.month === month);
  if (!record) {
    return {
      ok: false,
      shop_id,
      month,
      error: "no_record",
      message: `No supplies spend record found for ${shop_id} in ${month}.`,
    };
  }
  return {
    ok: true,
    shop_id: record.shop_id,
    month: record.month,
    supplies_spend_pkr: record.supplies_spend_pkr,
    currency: record.currency,
    source: "made_up_records",
  };
}
