import { describe, expect, it } from "vitest";
import { executeToolCall } from "../../src/mcp/execute";
import { makeMcpState } from "../../src/mcp/ledger-data";

describe("ask_books DB date normalization", () => {
  it("returns YYYY-MM-DD when pg returns DATE as JS Date (no UTC shift)", async () => {
    const state = makeMcpState();
    const identity = {
      kind: "session" as const,
      session: { userId: "user-a-owner", activeOrganizationId: "company-a" },
      memberships: { getMembership: async (userId: string, companyId: string) => (userId === "user-a-owner" && companyId === "company-a") ? { userId, companyId, role: "owner" as const, active: true } : null },
    };
    // pg DATE can come back as a JS Date (local midnight). Ensure we don't shift day via toISOString().
    const pgDate = new Date(2026, 9, 3); // 2026-10-03 local
    const db = {
      query: async () => ({ rows: [{ id: "exp1", amount_pkr: "2000.00", note: "merchant:Metro Flour | category:supplies | Flour", created_at: new Date("2026-10-03T00:00:00Z"), expense_date: pgDate, category: "supplies", supplier: "Metro Flour", currency: "PKR" }] }),
    };
    const setTenantContext = async () => {};
    const res: any = await executeToolCall(state, identity as any, "ask_books", { query_type: "spend_by_category", period_start: "2026-10-01", period_end: "2026-10-31", category: "supplies" }, { db, setTenantContext });
    expect(res.ok).toBe(true);
    expect(res.structuredContent.total_pkr).toBe("2000.00");
    expect(res.structuredContent.entries[0].date).toBe("2026-10-03");
  });
});
