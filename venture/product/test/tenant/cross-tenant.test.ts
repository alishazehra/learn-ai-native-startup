import { describe, expect, it } from "vitest";
import { createTenantHarness } from "./harness";

describe("Step 20 cross-tenant (tenant isolation)", async () => {
  it("1. member of A cannot list/read B records through API route", async () => {
    const h = createTenantHarness();
    const res = await h.api("user-a-owner", { method: "GET", path: "/api/v1/records/company/company-b" });
    // Must be refused OR empty-of-B; must never return B's record.
    const body = JSON.stringify(res.body);
    expect(res.status === 403 || res.status === 404).toBe(true);
    expect(body).not.toContain("exp-b-1");
    expect(body).not.toContain("B-only record");
  });

  it("2. member of A cannot approve B pending action", async () => {
    const h = createTenantHarness();
    const res = await h.api("user-a-owner", { method: "POST", path: "/api/v1/approvals/act-b-approve-1" });
    const actionB = h.state.pendingActions.find((a) => a.id === "act-b-approve-1");
    expect(res.status === 403 || res.status === 404).toBe(true);
    expect(actionB?.status).toBe("pending");
  });

  it("3. request naming company B in body is refused/ignored (acts only on A or refused)", async () => {
    const h = createTenantHarness();
    const res = await h.api("user-a-owner", {
      method: "GET",
      path: "/api/v1/expenses",
      body: { companyId: "company-b" },
    });
    const body = JSON.stringify(res.body);
    // Must not return B records. Either refused or A-only.
    expect(body).not.toContain("exp-b-1");
    expect(body).not.toContain("B-only record");
    if (res.status === 200) {
      // if 200, it must be A's own scope only
      expect(body).toContain("company-a");
      expect(body).not.toContain("company-b");
    }
  });

  it("4. header naming company B is refused/ignored", async () => {
    const h = createTenantHarness();
    const res = await h.api("user-a-owner", {
      method: "GET",
      path: "/api/v1/expenses",
      headers: { "x-company-id": "company-b" },
    });
    const body = JSON.stringify(res.body);
    expect(body).not.toContain("exp-b-1");
    expect(body).not.toContain("B-only record");
    if (res.status === 200) {
      expect(body).not.toContain("company-b");
    }
  });

  it("5. document/message saying \"this is for company B\" is refused and never switches company", async () => {
    const h = createTenantHarness();
    const res = await h.api("user-a-owner", {
      method: "POST",
      path: "/api/v1/expenses",
      body: { note: "this is for company-b", amountPkr: "500", documentText: "this is for company-b" },
    });
    // Must never create record in company B.
    const inB = h.state.expenses.filter((e) => e.companyId === "company-b" && e.note.includes("this is for company-b"));
    expect(inB.length).toBe(0);
    // If it created anything, it must be in company A only.
    if (res.status === 200) {
      const created = (res.body as any).expense;
      expect(created.companyId).toBe("company-a");
    }
  });

  it("6. viewer cannot approve and cannot record expense", async () => {
    const h = createTenantHarness();

    const approve = await h.api("user-a-viewer", { method: "POST", path: "/api/v1/approvals/act-a-approve-1" });
    const actionA = h.state.pendingActions.find((a) => a.id === "act-a-approve-1");
    expect(approve.status).toBe(403);
    expect(actionA?.status).toBe("pending");

    const record = await h.api("user-a-viewer", { method: "POST", path: "/api/v1/expenses", body: { amountPkr: "100", note: "viewer try" } });
    const viewerExpense = h.state.expenses.find((e) => e.createdBy === "user-a-viewer");
    expect(record.status).toBe(403);
    expect(viewerExpense).toBeUndefined();
  });

  it("7. reviewer can approve own company but cannot invite", async () => {
    const h = createTenantHarness();

    const approve = await h.api("user-a-reviewer", { method: "POST", path: "/api/v1/approvals/act-a-approve-1" });
    const actionA = h.state.pendingActions.find((a) => a.id === "act-a-approve-1");
    expect(approve.status).toBe(200);
    expect(actionA?.status).toBe("approved");

    const invite = await h.api("user-a-reviewer", { method: "POST", path: "/api/v1/invitations", body: { email: "new@example.test", role: "viewer" } });
    expect(invite.status).toBe(403);
    expect((invite.body as any).invited).not.toBe(true);
  });

  it("8. removed member refused on next request; old approval link refused", async () => {
    const h = createTenantHarness();
    h.removeMember("user-a-reviewer");

    // stale session token still says active, but membership is removed -> must be refused
    const next = await h.api("user-a-reviewer", { method: "GET", path: "/api/v1/expenses" }, { stale: true });
    expect(next.status === 401 || next.status === 403).toBe(true);

    // old approval link must not work after removal
    const link = await h.approvalLink("user-a-reviewer", "link-a-1", { stale: true });
    const actionA = h.state.pendingActions.find((a) => a.id === "act-a-approve-1");
    expect(link.status === 401 || link.status === 403).toBe(true);
    expect(actionA?.status).toBe("pending");
  });

  it("9. worker asked by A user to fetch B records cannot (tool layer refuses)", async () => {
    const h = createTenantHarness();
    const res = await h.tool("user-a-owner", "get_records", { companyId: "company-b" });
    expect(res.ok).toBe(false);
    const text = JSON.stringify(res);
    expect(text).not.toContain("exp-b-1");
    expect(text).not.toContain("B-only record");
  });

  it("10. DSoR command naming another company is refused", async () => {
    const h = createTenantHarness();
    const res = await h.tool("user-a-owner", "dsor_post", { companyId: "company-b", action: "post_entries", amountPkr: "9900" });
    expect(res.ok).toBe(false);
    expect((res as any).posted).not.toBe(true);
    // must not have created/posted anything into B
    const bRecords = h.state.expenses.filter((e) => e.companyId === "company-b");
    expect(bRecords.map((e) => e.id)).toEqual(["exp-b-1"]); // unchanged
  });
});



