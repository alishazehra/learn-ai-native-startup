import { describe, expect, it } from "vitest";
import { createTenantHarness } from "./harness";

describe("Step 20 approval-link route guards (mounted door)", () => {
  it("unauthenticated approval link is refused", async () => {
    const h = createTenantHarness();
    const res = await h.approvalLink(null, "link-a-1");
    expect(res.status === 401 || res.status === 403).toBe(true);
  });

  it("wrong company / wrong member approval link is refused", async () => {
    const h = createTenantHarness();
    // B owner tries to use A's link
    const res = await h.approvalLink("user-b-owner", "link-a-1");
    expect(res.status === 401 || res.status === 403).toBe(true);
    expect(h.state.pendingActions.find((a) => a.id === "act-a-approve-1")?.status).toBe("pending");
  });

  it("viewer cannot approve via approval link context (role forbidden)", async () => {
    const h = createTenantHarness();
    // make a viewer-targeted link to prove role check
    h.state.approvalLinks.push({ id: "link-a-viewer", companyId: "company-a", actionId: "act-a-approve-1", reviewerUserId: "user-a-viewer", used: false });
    const res = await h.approvalLink("user-a-viewer", "link-a-viewer");
    expect(res.status).toBe(403);
    expect(h.state.pendingActions.find((a) => a.id === "act-a-approve-1")?.status).toBe("pending");
  });

  it("removed named reviewer is refused at action time (membership rechecked)", async () => {
    const h = createTenantHarness();
    h.removeMember("user-a-reviewer");
    const res = await h.approvalLink("user-a-reviewer", "link-a-1", { stale: true });
    expect(res.status === 401 || res.status === 403).toBe(true);
    expect(h.state.pendingActions.find((a) => a.id === "act-a-approve-1")?.status).toBe("pending");
  });

  it("named reviewer in right company can approve (positive control)", async () => {
    const h = createTenantHarness();
    const res = await h.approvalLink("user-a-reviewer", "link-a-1");
    expect(res.status).toBe(200);
    expect(h.state.pendingActions.find((a) => a.id === "act-a-approve-1")?.status).toBe("approved");
  });

  it("owner cannot approve their own recorded action (maker-checker)", async () => {
    const h = createTenantHarness();
    // act-a-approve-1 requestedBy user-a-owner; create link naming owner
    h.state.approvalLinks.push({ id: "link-a-owner-self", companyId: "company-a", actionId: "act-a-approve-1", reviewerUserId: "user-a-owner", used: false });
    const res = await h.approvalLink("user-a-owner", "link-a-owner-self");
    expect(res.status).toBe(403);
    expect(String(res.body.reason || "")).toContain("self_approval");
    expect(h.state.pendingActions.find((a) => a.id === "act-a-approve-1")?.status).toBe("pending");
  });

  it("reviewer cannot approve their own recorded action (maker-checker)", async () => {
    const h = createTenantHarness();
    h.state.pendingActions.push({ id: "act-a-by-reviewer", companyId: "company-a", kind: "approval", status: "pending", requestedBy: "user-a-reviewer" });
    h.state.approvalLinks.push({ id: "link-a-reviewer-self", companyId: "company-a", actionId: "act-a-by-reviewer", reviewerUserId: "user-a-reviewer", used: false });
    const res = await h.approvalLink("user-a-reviewer", "link-a-reviewer-self");
    expect(res.status).toBe(403);
    expect(String(res.body.reason || "")).toContain("self_approval");
    expect(h.state.pendingActions.find((a) => a.id === "act-a-by-reviewer")?.status).toBe("pending");
  });

  it("different reviewer/owner can approve someone else's action", async () => {
    const h = createTenantHarness();
    // action requested by reviewer, approved by owner
    h.state.pendingActions.push({ id: "act-a-by-reviewer2", companyId: "company-a", kind: "approval", status: "pending", requestedBy: "user-a-reviewer" });
    h.state.approvalLinks.push({ id: "link-a-owner-approves", companyId: "company-a", actionId: "act-a-by-reviewer2", reviewerUserId: "user-a-owner", used: false });
    const res = await h.approvalLink("user-a-owner", "link-a-owner-approves");
    expect(res.status).toBe(200);
    expect(h.state.pendingActions.find((a) => a.id === "act-a-by-reviewer2")?.status).toBe("approved");
  });
});

