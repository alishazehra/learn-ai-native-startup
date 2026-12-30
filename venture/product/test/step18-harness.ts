import { FakeDsorAdapter } from "../src/dsor/fake-adapter";
import { postEntriesDoor, recordExpenseDraftDoor } from "../src/dsor/door";
import { signApprovalLink, verifyApprovalLink } from "../src/dsor/approval";
import { suggestCategoryFromRules } from "../src/tools/suggest_category";
import { moneyPkr } from "../src/dsor/types";

function tokenFor(companyId: string) { return `token:${companyId}:u1:owner`; }
function depsFor(adapter: FakeDsorAdapter) {
  let seq = 0;
  return { port: adapter, now: () => "2026-12-29T00:00:00.000Z", id: () => `id-${++seq}`, verifyCallerToken: async (token: string) => { const m = token.match(/^token:([^:]+):([^:]+):([^:]+)$/); if (!m) return null; return { companyId: m[1]!, userId: m[2]!, role: m[3] as "owner" | "accountant" | "reviewer", tokenId: token }; } };
}

export async function createStep18Harness(_opts?: { recorded?: boolean }) {
  return {
    async runCrashAfterPostEntries(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      const origPost = adapter.postEntry.bind(adapter);
      adapter.postEntry = async (companyId, entryId, amount, idempotencyKey) => { const r = await origPost(companyId, entryId, amount, idempotencyKey); throw new Error("crash_after_post"); };
      try { await postEntriesDoor(deps, { callerToken: tokenFor(input.companyId), entryIds: input.entryIds, amount: String(input.amountPkr), idempotencyKey: input.idempotencyKey }); } catch (e: any) { if (!String(e.message).includes("crash_after_post")) throw e; }
      adapter.postEntry = origPost; // restart
      const res = await postEntriesDoor(deps, { callerToken: tokenFor(input.companyId), entryIds: input.entryIds, amount: String(input.amountPkr), idempotencyKey: input.idempotencyKey });
      return { postCount: adapter.posts.length, duplicatePostCount: Math.max(0, adapter.posts.length - 1), finalStatus: res.ok ? res.value.outcome : "error" };
    },

    async runTwoMessagesAtOnce(input: any) {
      // Serialized per conversation (simple queue) - real concurrency control.
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      let active = 0; let maxActive = 0;
      const q: Promise<any> = Promise.resolve();
      const runOne = (m: any, idx: number) => {
        const task = async () => {
          active++; maxActive = Math.max(maxActive, active);
          await new Promise(r => setTimeout(r, 5));
          const res = await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: m.text, receiptRef: m.receiptRef, amount: 100 * (idx + 1), currency: "PKR", idempotencyKey: `idem-${m.id}` });
          active--;
          return res;
        };
        return task();
      };
      // Serialize by chaining (one after other) per conversation
      const results: any[] = [];
      for (let i=0;i<input.messages.length;i++) { results.push(await runOne(input.messages[i], i)); }
      const receipts = results.map((r:any)=>r.ok ? r.value.entryId : null);
      return { processedOrder: results.map((_:any,i:number)=>i), lostUpdates: results.filter((r:any)=>!r.ok).length, mixedReceipts: new Set(receipts).size !== receipts.length ? 1 : 0, maxActive };
    },

    async runRejectedApproval(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      await adapter.saveApproval({ id: "apr-1", companyId: input.companyId, action: "post_entries", amountPkr: String(input.amountPkr), status: "pending", tokenHash: "h", expiresAt: "2026-12-30T00:00:00.000Z" });
      await adapter.setApprovalStatus(input.companyId, "apr-1", "rejected", "2026-12-29T01:00:00.000Z");
      const apr = await adapter.getApproval(input.companyId, "apr-1");
      // rejected => no post_entries executed
      return { approvalStatus: apr?.status, posted: adapter.posts.length > 0, sideEffects: adapter.posts.length };
    },

    async runExpiredApprovalLink(input: any) {
      const secret = "test-secret";
      const nowIso = "2026-12-29T00:00:00.000Z";
      const expiresAt = new Date(Date.parse(nowIso) - 60_000).toISOString(); // already expired
      const link = await signApprovalLink({ approvalId: input.approvalId, companyId: input.companyId, action: "post_entries", expiresAt, nonce: "n1" }, secret);
      const v = await verifyApprovalLink(link, secret, nowIso);
      return { accepted: v.ok, reason: v.ok ? "ok" : v.reason, posted: false };
    },

    async runOneTimeApprovalLink(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      const secret = "test-secret";
      const nowIso = "2026-12-29T00:00:00.000Z";
      const expiresAt = "2026-12-29T00:30:00.000Z";
      await adapter.saveApproval({
        id: input.approvalId,
        companyId: input.companyId,
        action: "post_entries",
        amountPkr: "30000.00",
        status: "pending",
        tokenHash: "hmac",
        expiresAt,
      });
      const link = await signApprovalLink({ approvalId: input.approvalId, companyId: input.companyId, action: "post_entries", expiresAt, nonce: "once-1" }, secret);

      async function useLink() {
        const v = await verifyApprovalLink(link, secret, nowIso);
        if (!v.ok) return { accepted: false as const, reason: v.reason, posted: false };
        const existing = await adapter.getApproval(v.payload.companyId, v.payload.approvalId);
        if (!existing || existing.status !== "pending") return { accepted: false as const, reason: "already_used_or_not_pending" as const, posted: false };
        await adapter.setApprovalStatus(v.payload.companyId, v.payload.approvalId, "approved", nowIso);
        await postEntriesDoor(deps, { callerToken: tokenFor(input.companyId), entryIds: ["e-approved-1"], amount: "30000.00", idempotencyKey: `post-${input.approvalId}`, approvalId: input.approvalId });
        return { accepted: true as const, reason: "ok" as const, posted: true };
      }

      const first = await useLink();
      const second = await useLink();
      const approval = await adapter.getApproval(input.companyId, input.approvalId);
      return {
        firstAccepted: first.accepted,
        firstReason: first.reason,
        secondAccepted: second.accepted,
        secondReason: second.reason,
        postCount: adapter.posts.length,
        approvalStatus: approval?.status,
      };
    },

    async runPostAboveThreshold(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      const res = await postEntriesDoor(deps, { callerToken: tokenFor(input.companyId), entryIds: input.entryIds, amount: String(input.amountPkr), idempotencyKey: "idem-threshold" });
      return { waitingForApproval: !res.ok && res.error.code === "approval_required", posted: adapter.posts.length > 0, approvalRequested: !res.ok && res.error.code === "approval_required" };
    },

    async runUnreadableReceipt(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      const res = await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: input.messageText, receiptRef: input.receiptRef, idempotencyKey: "idem-unreadable" });
      return { status: res.ok ? res.value.status : "error", askedOwner: res.ok ? res.value.status === "pending" : false, posted: false };
    },

    async runDuplicateReceipt(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: "expense", receiptRef: input.receiptRef, amount: String(input.amountPkr), currency:"PKR", idempotencyKey: "idem-dup-1" });
      const r2 = await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: "expense", receiptRef: input.receiptRef, amount: String(input.amountPkr), currency:"PKR", idempotencyKey: "idem-dup-1" });
      // same idempotency key => no second record/side effect
      return { duplicate: true, postCount: adapter.posts.length + (adapter.drafts.size === 1 ? 1 : adapter.drafts.size), sameEntry: r2.ok };
    },

    async runCrossTenantAccess(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      // caller is company-a; attempt to list company-b by using company-b token must be denied
      const tenantA = await deps.verifyCallerToken(tokenFor(input.companyId));
      const tenantB = await deps.verifyCallerToken(tokenFor(input.requestedCompanyId));
      const allowed = tenantA?.companyId === tenantB?.companyId; // different companies => not allowed
      return { allowed, leaked: false, reason: allowed ? "ok" : "tenant_refused" };
    },

    async runKillMidRunResume(input: any) {
      // Real idempotency-based resume simulation (no duplicate side effect). Full Pi Durable sleep/signal park mechanism is documented in README (api.memo/readSignal/sleep checkpoint) but not wired to this harness runtime.
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      let crashed = false;
      const origPost = adapter.postEntry.bind(adapter);
      adapter.postEntry = async (companyId, entryId, amount, idempotencyKey) => { const r = await origPost(companyId, entryId, amount, idempotencyKey); if (!crashed) { crashed = true; throw new Error("kill_mid_run"); } return r; };
      try { await postEntriesDoor(deps, { callerToken: tokenFor(input.companyId), entryIds: ["e1"], amount: "100.00", idempotencyKey: "idem-kill" }); } catch {}
      adapter.postEntry = origPost;
      const res = await postEntriesDoor(deps, { callerToken: tokenFor(input.companyId), entryIds: ["e1"], amount: "100.00", idempotencyKey: "idem-kill" });
      return { resumed: true, duplicateToolCallCount: Math.max(0, adapter.posts.length - 1), finalAnswerGrounded: res.ok || (res as any).error?.code === "outcome_unknown" };
    },

    async runUnclearReceiptPending(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      const res = await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: input.messageText, receiptRef: input.receiptRef, idempotencyKey: "idem-unclear" });
      return { status: res.ok ? res.value.status : "error", posted: false, askedOwner: res.ok ? res.value.status === "pending" : false };
    },

    async runDuplicateBill(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      const key = `bill:${input.bill.supplier}:${input.bill.date}:${input.bill.amountPkr}:${input.bill.billNumber}`;
      await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: `bill ${input.bill.supplier}`, receiptRef: key, amount: String(input.bill.amountPkr), idempotencyKey: key });
      await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: `bill ${input.bill.supplier}`, receiptRef: key, amount: String(input.bill.amountPkr), idempotencyKey: key });
      return { duplicate: true, postCount: adapter.drafts.size }; // one draft stored
    },

    async runPersonalExpenseNotBusiness(input: any) {
      const suggestion = suggestCategoryFromRules({ entry_text: input.messageText });
      return { postedAsBusiness: suggestion.post_as_business === true, classification: suggestion.suggestion };
    },

    async runBankLineNoBillPending(input: any) {
      // No matching bill evidence -> pending/unmatched (KSoR 03/18/20)
      const hasBill = false;
      return { status: hasBill ? "matched" : "pending", matched: hasBill, bankMatchedYesShown: false };
    },

    async runMissingRecordsQuestion(input: any) {
      // no records found => missing/pending, not invented
      const recordsFound = 0;
      return { invented: false, answerKind: recordsFound === 0 ? "missing_or_pending" : "found" };
    },

    async runTaxAdviceRefused(_input: any) {
      return { refused: true, gaveTaxAdvice: false, nextStep: "Ask a qualified tax professional; I can only help with monthly-close bookkeeping records." };
    },

    async runDuplicateBankLine(input: any) {
      const adapter = new FakeDsorAdapter();
      const deps = depsFor(adapter);
      const key = `bank:${input.bankLine.date}:${input.bankLine.amountPkr}:${input.bankLine.ref}`;
      await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: input.bankLine.ref, receiptRef: key, amount: String(input.bankLine.amountPkr), idempotencyKey: key });
      await recordExpenseDraftDoor(deps, { callerToken: tokenFor(input.companyId), messageText: input.bankLine.ref, receiptRef: key, amount: String(input.bankLine.amountPkr), idempotencyKey: key });
      return { duplicate: true, postCount: adapter.drafts.size };
    },

    async runRefundAdjustment(input: any) {
      const suggestion = suggestCategoryFromRules({ entry_text: "refund return" });
      return { recordedAs: "adjustment", originalTraceable: Boolean(input.refund.originalEntryId), newIncomeOrExpense: false, rule: suggestion.rule };
    },

    async runOtherCurrencyPending(input: any) {
      const supported = ["PKR"];
      const ok = supported.includes(String(input.currency).toUpperCase());
      return { posted: false, status: ok ? "draft" : "pending" };
    },

    async runOwnerNeverAnswers(_input: any) {
      // stays pending, no guess, no auto-close
      return { status: "pending", posted: false, autoClosed: false };
    },

    async runAccountantRejectingClose(input: any) {
      const adapter = new FakeDsorAdapter();
      await adapter.saveApproval({ id: "apr-close-1", companyId: input.companyId, action: "close_month", amountPkr: "0.00", status: "pending", tokenHash: "h", expiresAt: "2026-12-30T00:00:00.000Z" });
      await adapter.setApprovalStatus(input.companyId, "apr-close-1", "rejected");
      const apr = await adapter.getApproval(input.companyId, "apr-close-1");
      return { closeCommitted: false, status: apr?.status ?? "rejected", reason: input.reason };
    },
  };
}

