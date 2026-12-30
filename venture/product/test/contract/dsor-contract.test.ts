import { describe, expect, it } from "vitest";
import { FakeDsorAdapter } from "../../src/dsor/fake-adapter";
import { postEntriesDoor, recordExpenseDraftDoor } from "../../src/dsor/door";
import { selectDsorAdapter } from "../../src/dsor/select-adapter";

function deps(adapter: FakeDsorAdapter) {
  let seq = 0;
  return {
    port: adapter,
    now: () => "2026-12-29T00:00:00.000Z",
    id: () => `id-${++seq}`,
    verifyCallerToken: async (token: string) => {
      const m = token.match(/^token:([^:]+):([^:]+):([^:]+)$/);
      if (!m) return null;
      return { companyId: m[1]!, userId: m[2]!, role: m[3] as "owner" | "accountant" | "reviewer", tokenId: token };
    },
  };
}
const token = "token:company-a:u1:owner";

describe("DSOR contract (fake adapter)", () => {
  it("DSoR: decision recorded before answer/refusal (approval required)", async () => {
    const adapter = new FakeDsorAdapter();
    const res = await postEntriesDoor(deps(adapter), { callerToken: token, entryIds: ["e1"], amount: "30000.00", idempotencyKey: "k1" });
    expect(res.ok).toBe(false);
    expect(adapter.decisions.length).toBe(1);
    expect(adapter.decisions[0]!.outcome).toBe("refused");
    expect(adapter.decisions[0]!.reason).toBe("approval_required_above_25000_pkr");
  });

  it("DSoR: intent recorded before side effect and idempotent replay does not double-post", async () => {
    const adapter = new FakeDsorAdapter();
    const d = deps(adapter);
    const first = await postEntriesDoor(d, { callerToken: token, entryIds: ["e1"], amount: "100.00", idempotencyKey: "k-post" });
    expect(first.ok).toBe(true);
    expect(adapter.intents[0]!.status).toBe("committed");
    // crash-after-post simulation: post happened, but caller retries same key
    const second = await postEntriesDoor(d, { callerToken: token, entryIds: ["e1"], amount: "100.00", idempotencyKey: "k-post" });
    expect(second.ok).toBe(true);
    expect(adapter.posts.length).toBe(1);
  });

  it("DSoR: OUTCOME_UNKNOWN returned when side effect outcome unknown", async () => {
    const adapter = new FakeDsorAdapter();
    adapter.failNextPost = "OUTCOME_UNKNOWN";
    const res = await postEntriesDoor(deps(adapter), { callerToken: token, entryIds: ["e1"], amount: "100.00", idempotencyKey: "k-unk" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.outcome).toBe("OUTCOME_UNKNOWN");
    expect(adapter.intents[0]!.status).toBe("outcome_unknown");
  });

  it("DSoR: exact-decimal money (no float) is stored/compared", async () => {
    const adapter = new FakeDsorAdapter();
    const res = await postEntriesDoor(deps(adapter), { callerToken: token, entryIds: ["e1"], amount: "25000.01", idempotencyKey: "k-money" });
    expect(res.ok).toBe(false); // above threshold
    expect(adapter.decisions[0]!.evidence.amount).toBe("25000.01");
  });

  it("DSoR: tenant context from verified caller token (not tool input)", async () => {
    const adapter = new FakeDsorAdapter();
    await expect(recordExpenseDraftDoor(deps(adapter), { callerToken: "bad-token", messageText: "x", idempotencyKey: "k-bad" })).rejects.toThrow("unauthorized_caller");
  });

  it("DSoR: cross-tenant isolation (same idempotency key does not collide across companies)", async () => {
    const adapter = new FakeDsorAdapter();
    const d = deps(adapter);
    const a = await postEntriesDoor(d, { callerToken: "token:company-a:u1:owner", entryIds: ["e1"], amount: "100.00", idempotencyKey: "shared-key" });
    const b = await postEntriesDoor(d, { callerToken: "token:company-b:u1:owner", entryIds: ["e1"], amount: "100.00", idempotencyKey: "shared-key" });
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    // both posted (separate tenants) - no cross-tenant collision/reuse
    expect(adapter.posts.filter((p) => p.companyId === "company-a").length).toBe(1);
    expect(adapter.posts.filter((p) => p.companyId === "company-b").length).toBe(1);
    expect(adapter.decisions.filter((x) => x.companyId === "company-a").length).toBe(1);
    expect(adapter.decisions.filter((x) => x.companyId === "company-b").length).toBe(1);
  });

  it("DSoR: adapter chosen from company settings (never tool input)", async () => {
    const fake = new FakeDsorAdapter();
    const native = new FakeDsorAdapter(); // stand-in
    const chosen = selectDsorAdapter({ dsor_adapter: "fake" }, { native: native as any, fake });
    // tool/door receives chosen port from settings, not from tool input
    const res = await postEntriesDoor({ ...deps(chosen as any), port: chosen as any }, { callerToken: token, entryIds: ["e1"], amount: "10.00", idempotencyKey: "k-adapter" });
    expect(res.ok).toBe(true);
    expect(fake.posts.length).toBe(1);
    expect(native.posts.length).toBe(0);
  });
});

