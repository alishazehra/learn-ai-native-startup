import { describe, expect, it } from "vitest";
import { postEntriesDoor } from "../src/dsor/door";
import { FakeDsorAdapter } from "../src/dsor/fake-adapter";

describe("Step 18 regression", () => {
  it("above-threshold replay after approval returns idempotent_replay (not approval_required)", async () => {
    const adapter = new FakeDsorAdapter();
    let seq = 0;
    const deps = {
      port: adapter,
      now: () => "2026-12-29T00:00:00.000Z",
      id: () => `id-${++seq}`,
      verifyCallerToken: async (token: string) => {
        const m = token.match(/^token:([^:]+):([^:]+):([^:]+)$/);
        if (!m) return null;
        return { companyId: m[1]!, userId: m[2]!, role: m[3] as "owner" | "accountant" | "reviewer", tokenId: token };
      },
    };
    await adapter.saveApproval({ id: "apr-1", companyId: "company-a", action: "post_entries", amountPkr: "30000.00", status: "approved", tokenHash: "h", expiresAt: "2026-12-30T00:00:00.000Z", usedAt: "2026-12-29T00:00:00.000Z" });
    const first = await postEntriesDoor(deps, { callerToken: "token:company-a:u1:owner", entryIds: ["e1"], amount: "30000.00", idempotencyKey: "idem-above-replay", approvalId: "apr-1" });
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.value.outcome).toBe("posted");

    const replay = await postEntriesDoor(deps, { callerToken: "token:company-a:u1:owner", entryIds: ["e1"], amount: "30000.00", idempotencyKey: "idem-above-replay", approvalId: "apr-1" });
    expect(replay.ok).toBe(true);
    if (replay.ok) {
      expect(replay.decision.reason).toBe("idempotent_replay");
      expect(replay.value.posted).toBe(false);
    }
    // no duplicate intent/post
    const intents = (adapter as any).intents.filter((i: any) => i.idempotencyKey === "idem-above-replay");
    expect(intents.length).toBe(1);
  });
});
