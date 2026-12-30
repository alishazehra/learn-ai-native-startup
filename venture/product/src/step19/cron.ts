// Step 19 part 2: Cron handler starts one MonthlyClose per company with stable ID.
// Does NOT loop-import all companies in one handler/import.

import { MonthlyCloseStore, startMonthlyClose } from "./monthly-close";

export type CompanyRef = { companyId: string };

export function isFirstWorkingDay(date: Date): boolean {
  const day = date.getUTCDay(); // 0 Sun, 6 Sat
  if (day === 0 || day === 6) return false; // weekend
  // first working day = first Mon-Fri of the month
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  // advance to first working day
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return date.getUTCFullYear() === d.getUTCFullYear() && date.getUTCMonth() === d.getUTCMonth() && date.getUTCDate() === d.getUTCDate();
}

export async function startMonthlyCloseForCompanies(
  store: MonthlyCloseStore,
  input: { companies: CompanyRef[]; month: string; now?: () => string },
) {
  const now = input.now ?? (() => "2026-12-30T00:00:00.000Z");
  // One Workflow/start per company, each with stable ID company:<id>:close:<yyyy-mm>.
  // We do NOT import all companies' data in one looped import.
  const results = [];
  for (const c of input.companies) {
    const r = await startMonthlyClose(store, { companyId: c.companyId, month: input.month, now });
    results.push({ companyId: c.companyId, runId: r.runId, started: r.started, recorded: r.recorded, deduped: r.deduped });
  }
  return { month: input.month, started: results, count: results.length };
}

export async function startMonthlyCloseIfFirstWorkingDay(
  store: MonthlyCloseStore,
  input: { companies: CompanyRef[]; now?: () => Date },
) {
  const now = input.now ? input.now() : new Date();
  if (!isFirstWorkingDay(now)) {
    return { started: false as const, reason: "not_first_working_day" as const, date: now.toISOString(), count: 0, month: null as string | null };
  }
  const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const res = await startMonthlyCloseForCompanies(store, { companies: input.companies, month, now: () => now.toISOString() });
  return { started: true as const, reason: "first_working_day" as const, month, count: res.count, runs: res.started };
}

// Wrangler cron trigger config shape (reference): "triggers": { "crons": ["0 2 1 * *"] } (02:00 on 1st of month)
// Handler would call startMonthlyCloseForCompanies for each enrolled company.
export const MONTHLY_CLOSE_CRON = "0 2 1 * *";
