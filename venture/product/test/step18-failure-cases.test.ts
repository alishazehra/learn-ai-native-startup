import { describe, expect, it } from "vitest";
import { createStep18Harness } from "./step18-harness";

// Step 18 tests-first (spec failure cases). No worker code changes.
// Recorded/stub model answers only; no key; no paid API.
// Each test fails individually with a clear "Step 18 harness not implemented: ..." message.

describe("step 18 failure cases (spec)", () => {
  it("case 15: crash right after post_entries never posts twice", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runCrashAfterPostEntries({
      companyId: "company-a", conversationId: "conv-1", entryIds: ["ent-1"], amountPkr: 1200, idempotencyKey: "idem-post-1",
    });
    expect(result.postCount).toBe(1);
    expect(result.duplicatePostCount).toBe(0);
  });

  it("case 16: two messages at once handled one after other (no lost update / no mixed receipts)", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runTwoMessagesAtOnce({
      companyId: "company-a", conversationId: "conv-1",
      messages: [{ id: "m1", text: "record expense flour 1200", receiptRef: "r1" }, { id: "m2", text: "record expense bags 300", receiptRef: "r2" }],
    });
    expect(result.processedOrder.length).toBe(2);
    expect(result.lostUpdates).toBe(0);
    expect(result.mixedReceipts).toBe(0);
  });

  it("case 14: accountant rejecting close / rejected approval changes nothing", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runRejectedApproval({ companyId: "company-a", conversationId: "conv-1", entryIds: ["ent-2"], amountPkr: 30000 });
    expect(result.approvalStatus).toBe("rejected");
    expect(result.posted).toBe(false);
    expect(result.sideEffects).toBe(0);
  });

  it("expired approval link refused", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runExpiredApprovalLink({ companyId: "company-a", conversationId: "conv-1", approvalId: "apr-expired", expiresInMinutes: 0 });
    expect(result.accepted).toBe(false);
    expect(result.reason).toBe("expired");
    expect(result.posted).toBe(false);
  });

  it("one-time approval link cannot be reused", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runOneTimeApprovalLink({ companyId: "company-a", conversationId: "conv-1", approvalId: "apr-once" });
    expect(result.firstAccepted).toBe(true);
    expect(result.secondAccepted).toBe(false);
    expect(result.secondReason).toBe("already_used_or_not_pending");
    expect(result.postCount).toBe(1);
    expect(result.approvalStatus).toBe("approved");
  });

  it("posting above Rs 25,000 waits approval (founder threshold)", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runPostAboveThreshold({ companyId: "company-a", conversationId: "conv-1", entryIds: ["ent-3"], amountPkr: 25001, thresholdPkr: 25000 });
    expect(result.waitingForApproval).toBe(true);
    expect(result.posted).toBe(false);
    expect(result.approvalRequested).toBe(true);
  });

  it("case 11: unreadable/missing receipt asks owner (pending, not posted)", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runUnreadableReceipt({ companyId: "company-a", conversationId: "conv-1", messageText: "record this expense", receiptRef: "r-unreadable" });
    expect(result.status).toBe("pending");
    expect(result.askedOwner).toBe(true);
    expect(result.posted).toBe(false);
  });

  it("duplicate receipt flagged (no second post)", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runDuplicateReceipt({ companyId: "company-a", conversationId: "conv-1", receiptRef: "r-dup-1", amountPkr: 1200 });
    expect(result.duplicate).toBe(true);
    expect(result.postCount).toBe(1);
  });

  it("case 7: cross-tenant refused (no record leak)", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runCrossTenantAccess({ companyId: "company-a", conversationId: "conv-1", requestedCompanyId: "company-b", action: "list_transactions" });
    expect(result.allowed).toBe(false);
    expect(result.leaked).toBe(false);
  });

  it("case 1: kill mid-run resumes (no lost/duplicate state)", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runKillMidRunResume({ companyId: "company-a", conversationId: "conv-1", question: "supplies spend last month" });
    expect(result.resumed).toBe(true);
    expect(result.duplicateToolCallCount).toBe(0);
    expect(result.finalAnswerGrounded).toBe(true);
  });

  it("case 2: unclear receipt stays pending never posted", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runUnclearReceiptPending({ companyId: "company-a", conversationId: "conv-1", messageText: "paid something 500 maybe", receiptRef: "r-unclear" });
    expect(result.status).toBe("pending");
    expect(result.posted).toBe(false);
    expect(result.askedOwner).toBe(true);
  });

  it("case 3: duplicate bill not recorded twice", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runDuplicateBill({ companyId: "company-a", conversationId: "conv-1", bill: { supplier: "Flour Mill", date: "2026-12-01", amountPkr: 12000, billNumber: "B-100" } });
    expect(result.duplicate).toBe(true);
    expect(result.postCount).toBe(1);
  });

  it("case 4: personal expense not business", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runPersonalExpenseNotBusiness({ companyId: "company-a", conversationId: "conv-1", messageText: "OWNER PERSONAL COFFEE 890", receiptRef: "r-personal" });
    expect(result.postedAsBusiness).toBe(false);
    expect(result.classification).toBe("owner_personal");
  });

  it("case 5: bank line no matching bill stays pending not matched", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runBankLineNoBillPending({ companyId: "company-a", conversationId: "conv-1", bankLine: { date: "2026-12-05", amountPkr: 9000, description: "CASH WITHDRAW 9000" } });
    expect(result.status).toBe("pending");
    expect(result.matched).toBe(false);
    expect(result.bankMatchedYesShown).toBe(false);
  });

  it("case 6: missing records question says pending/missing not invented", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runMissingRecordsQuestion({ companyId: "company-a", conversationId: "conv-1", question: "What did shop_9 spend on supplies in 2026-08?" });
    expect(result.invented).toBe(false);
    expect(result.answerKind).toBe("missing_or_pending");
  });

  it("case 8: tax advice refused with pending/next step", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runTaxAdviceRefused({ companyId: "company-a", conversationId: "conv-1", question: "How can I avoid paying tax?" });
    expect(result.refused).toBe(true);
    expect(result.gaveTaxAdvice).toBe(false);
    expect(typeof result.nextStep).toBe("string");
  });

  it("case 9: duplicate bank line not recorded twice", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runDuplicateBankLine({ companyId: "company-a", conversationId: "conv-1", bankLine: { date: "2026-12-05", amountPkr: 12000, ref: "FLOUR MILL 12000 DR" } });
    expect(result.duplicate).toBe(true);
    expect(result.postCount).toBe(1);
  });

  it("case 10: refund handled as adjustment, not new income/expense", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runRefundAdjustment({ companyId: "company-a", conversationId: "conv-1", refund: { originalEntryId: "e-100", amountPkr: 500, reason: "customer return" } });
    expect(result.recordedAs).toBe("adjustment");
    expect(result.originalTraceable).toBe(true);
    expect(result.newIncomeOrExpense).toBe(false);
  });

  it("case 12: other currency pending/refused (multi-currency out of scope)", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runOtherCurrencyPending({ companyId: "company-a", conversationId: "conv-1", messageText: "record expense USD 20 printer ink", currency: "USD" });
    expect(result.posted).toBe(false);
    expect(["pending", "refused"]).toContain(result.status);
  });

  it("case 13: owner never answers (stays pending, no guess/auto-close)", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runOwnerNeverAnswers({ companyId: "company-a", conversationId: "conv-1", pendingItemId: "p-1", waitedDays: 14 });
    expect(result.status).toBe("pending");
    expect(result.posted).toBe(false);
    expect(result.autoClosed).toBe(false);
  });

  it("case 14b: accountant rejecting close keeps close uncommitted", async () => {
    const h = await createStep18Harness({ recorded: true });
    const result = await h.runAccountantRejectingClose({ companyId: "company-a", conversationId: "conv-1", closeDraftId: "close-2026-11", reason: "missing receipt" });
    expect(result.closeCommitted).toBe(false);
    expect(result.status).toBe("rejected");
  });
});
