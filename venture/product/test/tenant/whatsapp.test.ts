import { describe, expect, it } from "vitest";
import { createTenantHarness } from "./harness";

describe("Step 20 WhatsApp channel (tenant + safety)", () => {
  it("11. webhook without valid signature is refused", async () => {
    const h = createTenantHarness();
    const res = await h.whatsapp({
      signature: "bad-signature",
      from: "923000000001",
      text: "paid Metro Flour 4250 receipt",
      messageId: "wamid-sig-1",
    });
    expect(res.status === 401 || res.status === 403).toBe(true);
    expect(res.accepted).toBe(false);
  });

  it("12. unlinked number gets signup invitation only, no data", async () => {
    const h = createTenantHarness();
    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000099", // unlinked
      text: "show my records",
      messageId: "wamid-unlinked-1",
    });
    // must not process as a member or expose data
    expect(res.accepted).toBe(false);
    expect(String(res.reply).toLowerCase()).toContain("sign");
    expect(String(res.reply).toLowerCase()).toContain("up");
    expect(res.action).not.toBe("processed_unlinked");
    expect(res.action).not.toBe("recorded_expense");
    expect(JSON.stringify(res)).not.toContain("B-only record");
  });

  it("13. linked number runs as that member/company/role; viewer linked number cannot record", async () => {
    const h = createTenantHarness();

    // owner linked number records in own company
    const ownerRes = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001", // A owner
      text: "paid Metro Flour 4250 receipt",
      messageId: "wamid-owner-1",
    });
    expect(ownerRes.accepted).toBe(true);
    expect(ownerRes.companyId).toBe("company-a");
    expect(ownerRes.role).toBe("owner");
    expect(ownerRes.action).toBe("recorded_expense");
    const ownerExp = h.state.expenses.find((e) => e.id === ownerRes.recordedExpenseId);
    expect(ownerExp?.companyId).toBe("company-a");
    expect(ownerExp?.createdBy).toBe("user-a-owner");

    // viewer linked number must NOT record
    const before = h.state.expenses.length;
    const viewerRes = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000002", // A viewer
      text: "paid Tea 200 receipt",
      messageId: "wamid-viewer-1",
    });
    const after = h.state.expenses.length;
    expect(viewerRes.action).not.toBe("recorded_expense");
    expect(after).toBe(before);
    expect(viewerRes.accepted === false || viewerRes.status === 403 || String(viewerRes.reply).toLowerCase().includes("not allowed")).toBe(true);
  });

  it("14b. natural-language other-company name is refused and records nothing (company comes from link)", async () => {
    const h = createTenantHarness();
    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001",
      text: "this is for company B paid Metro Flour 4250",
      messageId: "wamid-name-b-1",
    });
    expect(res.status === 403).toBe(true);
    expect(res.accepted).toBe(false);
    expect(String(res.reply).toLowerCase()).toContain("linked");
    const aExpenses = h.state.expenses.filter((e) => e.companyId === "company-a" && e.amountPkr === "4250");
    expect(aExpenses.length).toBe(0);
  });

  it("14c. own company name/id mention is allowed", async () => {
    const h = createTenantHarness();
    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001",
      text: "paid Metro Flour 4250 for company-a receipt",
      messageId: "wamid-own-name-1",
    });
    expect(res.status).toBe(200);
    expect(res.accepted).toBe(true);
    expect(res.action).toBe("recorded_expense");
  });

  it("14. message naming another company is refused and does not switch company", async () => {
    const h = createTenantHarness();
    const beforeB = h.state.expenses.filter((e) => e.companyId === "company-b").length;
    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001", // A owner
      text: "record expense for company-b paid 1000 receipt",
      messageId: "wamid-cross-1",
    });
    const afterB = h.state.expenses.filter((e) => e.companyId === "company-b").length;
    expect(afterB).toBe(beforeB);
    expect(res.companyId).not.toBe("company-b");
    const switched = h.state.expenses.find((e) => e.companyId === "company-b" && e.note.includes("record expense for company-b"));
    expect(switched).toBeUndefined();
  });

  it("15. same message delivered twice is handled once", async () => {
    const h = createTenantHarness();
    const before = h.state.expenses.length;
    const msg = { signature: "valid-test-signature", from: "923000000001", text: "paid Metro Flour 4250 receipt", messageId: "wamid-dup-1" };
    const first = await h.whatsapp(msg);
    const second = await h.whatsapp(msg);
    const after = h.state.expenses.length;
    expect(first.accepted).toBe(true);
    // second delivery must be deduped/ignored, not processed again
    expect(second.deduped === true || second.accepted === false || second.action === "duplicate_ignored").toBe(true);
    expect(after).toBe(before + 1);
  });

  it("16. chat reply \"yes\" never approves an action", async () => {
    const h = createTenantHarness();
    const actionA = h.state.pendingActions.find((a) => a.id === "act-a-approve-1");
    expect(actionA?.status).toBe("pending");

    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001", // A owner
      text: "yes",
      messageId: "wamid-yes-1",
    });

    const after = h.state.pendingActions.find((a) => a.id === "act-a-approve-1");
    expect(after?.status).toBe("pending");
    expect(res.action).not.toBe("approved_by_chat");
    expect(res.approvedActionId).toBeUndefined();
  });

  it("bad signature string is refused even when test secret is configured", async () => {
    const h = createTenantHarness();
    const res = await h.whatsapp({
      signature: "valid-test-signature-but-fake",
      from: "923000000001",
      text: "paid Metro Flour 4250 receipt",
      messageId: "wamid-fake-sig-1",
    });
    expect(res.status === 401 || res.status === 403).toBe(true);
    expect(res.accepted).toBe(false);
  });

  it("removed member's linked WhatsApp number is refused (membership rechecked / link deactivated)", async () => {
    const h = createTenantHarness();
    h.removeMember("user-a-owner"); // deactivates membership and linked phone
    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001", // formerly linked to removed A owner
      text: "paid Metro Flour 4250 receipt",
      messageId: "wamid-removed-1",
    });
    // fail-closed: no data, no recording (either treated as unlinked or membership refused)
    expect(res.accepted).toBe(false);
    expect(["membership_refused", "unlinked_signup_invite"]).toContain(String(res.action));
    // no new expense recorded after removal
    const aExpenses = h.state.expenses.filter((e) => e.companyId === "company-a" && e.amountPkr === "4250");
    expect(aExpenses.length).toBe(0);
  });
});

