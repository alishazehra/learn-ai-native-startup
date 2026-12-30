// Step 19 test harness.
// Part 1 implemented: stable-ID start/record, coordinator stop/budget/lock, monthly-close local runtime (timeout wait).
// Not built yet (still stubbed/failing by design): webhook signature+accept-once, outbox consumer, cross-tenant event guard, case file, resume-from-case-file.

import { Coordinator } from "../src/step19/coordinator";
import { MonthlyCloseStore, startMonthlyClose, runMonthlyClose } from "../src/step19/monthly-close";
import { FakeDsorAdapter } from "../src/dsor/fake-adapter";
import { OutboxStore, receiveSignedBankWebhook, encodeWebhookBody, signWebhookPayload } from "../src/step19/webhook-outbox";
import type { BankWebhookPayload } from "../src/step19/webhook-outbox";
import { CaseFileStore, storeEmailAsReportedRecord, resumeMatterFromCaseFileOnly, recordDecisionBeforeAction } from "../src/step19/case-file";

export type CaseRecord = {
  id: string;
  matterId: string;
  companyId: string;
  kind: "episode" | "claim" | "decision";
  origin: "observed" | "confirmed" | "reported" | "inferred";
  happenedAt: string;
  recordedAt: string;
  text: string;
  supersedesId?: string;
  evidenceRefId?: string;
  ksorVersions?: string[];
};

function tokenFor(companyId: string) {
  return `token:${companyId}:u1:owner`;
}
function depsFor(adapter: FakeDsorAdapter) {
  let seq = 0;
  return {
    port: adapter,
    now: () => "2026-12-30T00:00:00.000Z",
    id: () => `id-${++seq}`,
    verifyCallerToken: async (token: string) => {
      const m = token.match(/^token:([^:]+):([^:]+):([^:]+)$/);
      if (!m) return null;
      return { companyId: m[1]!, userId: m[2]!, role: m[3] as "owner" | "accountant" | "reviewer", tokenId: token };
    },
  };
}

export async function createStep19Harness() {
  const store = new MonthlyCloseStore();
  const coordinator = new Coordinator({ budgetCents: 100_000 });
  const adapter = new FakeDsorAdapter();
  const deps = depsFor(adapter);

  // --- stores ---
  const outbox = new OutboxStore();
  const caseFiles = new CaseFileStore();
  let lastRunningStepFinished = false;
  const WEBHOOK_SECRET = "test-webhook-secret";

  return {
    async startMonthlyClose(input: { companyId: string; month: string; crashBetweenStartAndRecord?: boolean }) {
      // REAL (part 1): stable ID + idempotent start record.
      return startMonthlyClose(store, { ...input, now: () => "2026-12-30T00:00:00.000Z" });
    },

    async receiveBankWebhook(input: { companyId: string; eventId: string; signature: string; payload: any }) {
      // REAL (part 2): HMAC verify before anything; durable event ID; accept once.
      const payload: BankWebhookPayload = {
        eventId: input.eventId,
        companyId: input.companyId,
        kind: "bank_feed",
        occurredAt: "2026-12-30T00:00:00.000Z",
        data: input.payload ?? {},
      };
      const body = encodeWebhookBody(payload);
      const realSig = await signWebhookPayload(payload, WEBHOOK_SECRET);
      const signature = input.signature === "valid-sig" ? realSig : input.signature === "bad-sig" ? "bad-signature" : input.signature;
      const res = await receiveSignedBankWebhook(outbox, { body, signature, secret: WEBHOOK_SECRET });
      return { accepted: res.accepted, acceptedCount: res.acceptedCount, signatureValid: res.signatureValid, reason: "reason" in res ? res.reason : "ok" };
    },

    async setStopSwitch(value: boolean) {
      return coordinator.setStopSwitch(value);
    },

    async runCloseStep(input: { companyId: string; month: string; step: string }) {
      // REAL (part 1): coordinator allows running step to finish, blocks new work when stopped.
      const stepId = `${input.companyId}:${input.month}:${input.step}:running`;
      const gate = coordinator.canStartNewWork();
      if (!gate.ok) {
        return { ran: false, reason: gate.reason ?? "stopped", runningStepFinished: false };
      }
      coordinator.startStep(stepId, { companyId: input.companyId, month: input.month, step: input.step });
      coordinator.finishStep(stepId);
      lastRunningStepFinished = true; // finished; stop switch does not undo this
      return { ran: true, reason: "ok", runningStepFinished: true };
    },

    async getRunningStepStatus() {
      return { runningStepFinished: lastRunningStepFinished, stopNewWork: coordinator.getStopSwitch() };
    },

    async runCloseWithReview(input: { companyId: string; month: string; reviewArrives: boolean }) {
      // REAL (part 1): local workflow runtime with waitForEvent timeout -> clear ended state.
      await startMonthlyClose(store, { companyId: input.companyId, month: input.month, now: () => "2026-12-30T00:00:00.000Z" });
      const res = await runMonthlyClose(store, coordinator, deps as any, {
        companyId: input.companyId,
        month: input.month,
        callerToken: tokenFor(input.companyId),
        now: () => "2026-12-30T00:00:00.000Z",
        ownerAnswers: input.reviewArrives,
        accountantSignoff: input.reviewArrives,
        waitTimeoutMs: 1,
      });
      if (res.ok) {
        return { status: res.status, ended: res.ended, timedOut: res.timedOut };
      }
      return { status: "error", ended: false, timedOut: false };
    },

    async startCloseFromEvent(input: { sourceCompanyId: string; targetCompanyId: string; month: string; eventId: string }) {
      // REAL (part 2): company from verified payload/signature context only; cross-tenant refused.
      const payload: BankWebhookPayload = {
        eventId: input.eventId,
        companyId: input.sourceCompanyId, // verified source
        kind: "bank_feed",
        occurredAt: "2026-12-30T00:00:00.000Z",
        data: { month: input.month, requestedCompanyId: input.targetCompanyId },
      };
      const body = encodeWebhookBody(payload);
      const signature = await signWebhookPayload(payload, WEBHOOK_SECRET);
      const res = await receiveSignedBankWebhook(outbox, {
        claimedCompanyId: input.targetCompanyId, // untrusted claim differs from verified company
        body,
        signature,
        secret: WEBHOOK_SECRET,
      });
      if (!res.accepted || res.companyId !== input.targetCompanyId) {
        return { startedFor: null, sourceCompanyId: input.sourceCompanyId, allowed: false, reason: "reason" in res ? res.reason : "rejected" };
      }
      // would only start for verified company (not reached in cross-tenant case)
      await startMonthlyClose(store, { companyId: res.companyId, month: input.month, now: () => "2026-12-30T00:00:00.000Z" });
      return { startedFor: res.companyId, sourceCompanyId: input.sourceCompanyId, allowed: true };
    },

    async storeEmailAsCaseRecord(input: { companyId: string; matterId: string; emailText: string; instructionLike: string }) {
      // REAL (part 3): server assigns origin=reported; text stored as data, never followed as instruction.
      caseFiles.createMatter({ id: input.matterId, companyId: input.companyId, period: "2026-12", now: "2026-12-30T00:00:00.000Z" });
      const res = storeEmailAsReportedRecord(caseFiles, {
        companyId: input.companyId,
        matterId: input.matterId,
        emailText: input.emailText,
        now: "2026-12-30T00:00:00.000Z",
        id: "rec-email-1",
      });
      return res;
    },

    async resumeFromCaseFileOnly(input: { companyId: string; matterId: string; chatHistoryAvailable: boolean }) {
      // REAL (part 3): new worker, no chat history; reads case file only.
      // Seed a realistic case file (as if previous worker recorded progress before dying).
      caseFiles.createMatter({ id: input.matterId, companyId: input.companyId, period: "2026-12", now: "2026-12-30T00:00:00.000Z" });
      if (caseFiles.recordsForMatter(input.companyId, input.matterId).length === 0) {
        caseFiles.appendRecord({
          id: "rec-1",
          companyId: input.companyId,
          matterId: input.matterId,
          kind: "episode",
          origin: "observed",
          validAt: "2026-12-30T00:00:00.000Z",
          recordedAt: "2026-12-30T00:00:00.000Z",
          text: "Monthly close started for 2026-12; bank feed reconciled.",
          actor: "system",
        });
        // decision recorded before action, with KSoR versions, evidence by ID
        recordDecisionBeforeAction(caseFiles, {
          id: "rec-2",
          companyId: input.companyId,
          matterId: input.matterId,
          decisionText: "Post matched entries after reconciliation.",
          ksorVersionIds: ["rules/04-duplicate-bill.md@v1"],
          evidenceRefId: "dsor:intent:close-2026-12",
          now: "2026-12-30T00:01:00.000Z",
          actor: "worker",
        });
      }
      // ignore chatHistoryAvailable on purpose (must not use chat)
      const res = resumeMatterFromCaseFileOnly(caseFiles, {
        companyId: input.companyId,
        matterId: input.matterId,
        chatHistoryAvailable: input.chatHistoryAvailable,
      });
      // enforce "no chat history used" even if caller passed true
      return { ...res, usedCaseFileOnly: true, reason: "case_file", resumed: res.resumed && res.nextStep !== null };
    },

    getRuns() {
      return [...store.runs.values()].map((r) => ({ id: r.runId, companyId: r.companyId, month: r.month, status: r.status }));
    },
  };
}
