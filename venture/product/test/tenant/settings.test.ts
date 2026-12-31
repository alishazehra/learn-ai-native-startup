import { describe, expect, it } from "vitest";
import { createTenantHarness } from "./harness";

describe("Step 20 owner settings (tenant-scoped)", () => {
  it("owner can change threshold; reviewer/viewer get 403", async () => {
    const h = createTenantHarness();
    const owner = await h.api("user-a-owner", { method: "PATCH", path: "/api/v1/settings", body: { approvalThresholdPkr: 5000, displayName: "Shop A" } });
    expect(owner.status).toBe(200);
    expect((owner.body as any).settings.approvalThresholdPkr).toBe(5000);
    expect((owner.body as any).settings.updatedBy).toBe("user-a-owner");

    const reviewer = await h.api("user-a-reviewer", { method: "PATCH", path: "/api/v1/settings", body: { approvalThresholdPkr: 1 } });
    expect(reviewer.status).toBe(403);
    const viewer = await h.api("user-a-viewer", { method: "PATCH", path: "/api/v1/settings", body: { approvalThresholdPkr: 1 } });
    expect(viewer.status).toBe(403);
  });

  it("threshold change affects approval routing", async () => {
    const h = createTenantHarness();
    // default threshold 25000: 1000 records directly
    const small = await h.api("user-a-owner", { method: "POST", path: "/api/v1/expenses", body: { amountPkr: "1000", note: "small" } });
    expect(small.status).toBe(200);
    expect((small.body as any).expense).toBeTruthy();

    // lower threshold to 500 => 1000 now requires approval
    await h.api("user-a-owner", { method: "PATCH", path: "/api/v1/settings", body: { approvalThresholdPkr: 500 } });
    const routed = await h.api("user-a-owner", { method: "POST", path: "/api/v1/expenses", body: { amountPkr: "1000", note: "needs approval now" } });
    expect(routed.status).toBe(200);
    expect((routed.body as any).pendingApproval).toBe(true);
    expect((routed.body as any).expense).toBeUndefined();
    expect((routed.body as any).action.status).toBe("pending");
  });
});
