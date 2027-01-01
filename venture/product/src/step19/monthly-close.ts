// Step 19 part 1: MonthlyClose local/stub runtime (no real Cloudflare Workflow deploy).
// Stable ID: company:<companyId>:close:<yyyy-mm>
// Restart between started and recorded must not duplicate: start record is idempotent.

import { postEntriesDoor } from "../dsor/door";
import type { DoorDeps } from "../dsor/door";
import { Coordinator } from "./coordinator";
import { publishCloseEventToQueue } from "../mcp/close-events";

export type CloseStatus =
  | "reconciling"
  | "posting_matches"
  | "collecting_exceptions"
  | "waiting_for_owner_answers"
  | "waiting_for_accountant_signoff"
  | "timed_out_waiting_for_review"
  | "delivering_reports"
  | "completed";

export type CloseRun = {
  runId: string; // stable ID
  companyId: string;
  month: string;
  status: CloseStatus;
  startedAt: string;
  recordedAt?: string;
  steps: Array<{ name: string; status: "done" | "waiting" | "timed_out"; at: string }>;
  exceptions: Array<{ id: string; reason: string }>;
  report?: { kind: "monthly_close_report"; companyId: string; month: string; deliveredAt: string };
};

export type StartRecord = {
  stableId: string;
  companyId: string;
  month: string;
  started: boolean;
  recorded: boolean;
  runCreated: boolean;
};

export class MonthlyCloseStore {
  readonly starts = new Map<string, StartRecord>();
  readonly runs = new Map<string, CloseRun>(); // keyed by stable ID
  readonly reviewEvents = new Map<string, { ownerAnswered?: boolean; accountantSignedOff?: boolean }>();

  stableId(companyId: string, month: string) {
    return `company:${companyId}:close:${month}`;
  }

  getStart(stableId: string) {
    return this.starts.get(stableId);
  }

  getRun(stableId: string) {
    return this.runs.get(stableId);
  }

  countRuns(companyId: string, month: string) {
    const stableId = this.stableId(companyId, month);
    return this.runs.has(stableId) ? 1 : 0;
  }

  markStarted(stableId: string, companyId: string, month: string) {
    const existing = this.starts.get(stableId);
    if (existing) return existing;
    const rec: StartRecord = { stableId, companyId, month, started: true, recorded: false, runCreated: false };
    this.starts.set(stableId, rec);
    return rec;
  }

  markRecordedAndCreateRunOnce(stableId: string, companyId: string, month: string, now: () => string) {
    const start = this.starts.get(stableId) ?? this.markStarted(stableId, companyId, month);
    if (start.recorded && start.runCreated && this.runs.has(stableId)) {
      return this.runs.get(stableId)!; // idempotent: already recorded
    }
    // record start then create run once
    start.recorded = true;
    if (!this.runs.has(stableId)) {
      const run: CloseRun = {
        runId: stableId,
        companyId,
        month,
        status: "reconciling",
        startedAt: now(),
        recordedAt: now(),
        steps: [],
        exceptions: [],
      };
      this.runs.set(stableId, run);
      start.runCreated = true;
      return run;
    }
    start.runCreated = true;
    return this.runs.get(stableId)!;
  }

  setReviewEvent(stableId: string, patch: { ownerAnswered?: boolean; accountantSignedOff?: boolean }) {
    const cur = this.reviewEvents.get(stableId) ?? {};
    this.reviewEvents.set(stableId, { ...cur, ...patch });
  }

  getReviewEvent(stableId: string) {
    return this.reviewEvents.get(stableId) ?? {};
  }
}

export async function startMonthlyClose(
  store: MonthlyCloseStore,
  input: { companyId: string; month: string; crashBetweenStartAndRecord?: boolean; now?: () => string },
) {
  const now = input.now ?? (() => "2026-12-30T00:00:00.000Z");
  const stableId = store.stableId(input.companyId, input.month);

  // If already recorded, return existing (idempotent / stable ID)
  const existing = store.getStart(stableId);
  if (existing?.recorded && store.getRun(stableId)) {
    return { started: true, recorded: true, runId: stableId, stableId, runCount: store.countRuns(input.companyId, input.month), deduped: true };
  }

  // Mark started first (durable intent to start). Crash may happen before recorded.
  store.markStarted(stableId, input.companyId, input.month);
  if (input.crashBetweenStartAndRecord) {
    // crash between "started" and "start recorded" - no run recorded
    return { started: true, recorded: false, runId: stableId, stableId, runCount: store.countRuns(input.companyId, input.month), deduped: false };
  }

  // Record start and create run once (idempotent)
  store.markRecordedAndCreateRunOnce(stableId, input.companyId, input.month, now);
  return { started: true, recorded: true, runId: stableId, stableId, runCount: store.countRuns(input.companyId, input.month), deduped: false };
}

export type WorkflowEvent =
  | { type: "owner_answers"; companyId: string; month: string }
  | { type: "accountant_signoff"; companyId: string; month: string };

export async function runMonthlyClose(
  store: MonthlyCloseStore,
  coordinator: Coordinator,
  deps: DoorDeps,
  input: {
    companyId: string;
    month: string;
    callerToken: string;
    now?: () => string;
    // local stub "events": if not provided, waits time out
    ownerAnswers?: boolean;
    accountantSignoff?: boolean;
    waitTimeoutMs?: number;
    eventQueue?: { send: (body: any) => Promise<void> };
    // Authority re-check before each consequential step (stateless: caller passes verifier).
    authorizeStep?: (step: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  },
) {
  const now = input.now ?? (() => "2026-12-30T00:00:00.000Z");
  const stableId = store.stableId(input.companyId, input.month);
  const lockKey = stableId;

  // coordinator lock per company+period
  if (!coordinator.hasLock(lockKey)) {
    const got = coordinator.acquireLock(lockKey);
    if (!got) {
      return { ok: false as const, reason: "locked", runId: stableId };
    }
  }

  const run = store.getRun(stableId) ?? store.markRecordedAndCreateRunOnce(stableId, input.companyId, input.month, now);

  const step = async (name: string, fn: () => Promise<void>) => {
    const gate = coordinator.canStartNewWork();
    if (!gate.ok) {
      run.steps.push({ name, status: "timed_out", at: now() });
      throw new Error(`stopped_before_${name}`);
    }
    if (input.authorizeStep) {
      const authz = await input.authorizeStep(name);
      if (!authz.ok) {
        run.steps.push({ name, status: "timed_out", at: now() });
        const err: any = new Error(`authority_stopped:${authz.reason}`);
        err.code = "authority_stopped";
        err.reason = authz.reason;
        throw err;
      }
    }
    const stepId = `${stableId}:${name}`;
    coordinator.startStep(stepId, { companyId: input.companyId, month: input.month, step: name });
    await fn();
    coordinator.finishStep(stepId);
    run.steps.push({ name, status: "done", at: now() });
  };

  try {
    // 1) reconcile
    await step("reconcile", async () => {
      run.status = "reconciling";
    });

    // 2) post matches via existing DSOR door only
    await step("post_matches", async () => {
      run.status = "posting_matches";
      // made-up match: post via DSOR door (not direct DB)
      await postEntriesDoor(deps, {
        callerToken: input.callerToken,
        entryIds: [`match-${input.month}-1`],
        amount: "100.00",
        currency: "PKR",
        idempotencyKey: `close:${stableId}:post-matches`,
      });
    });

    // 3) collect exceptions
    await step("collect_exceptions", async () => {
      run.status = "collecting_exceptions";
      run.exceptions = []; // stub: none
    });

    // 4) wait for owner answers (waitForEvent with timeout)
    run.status = "waiting_for_owner_answers";
    // Event: questions ready / waiting for you (IDs/count only, no record contents).
    await publishCloseEventToQueue(input.eventQueue, {
      name: "close.waiting_for_you",
      companyId: input.companyId,
      closeId: stableId,
      month: input.month,
      openQuestionsCount: run.exceptions.length,
    });
    const ownerArrived = input.ownerAnswers === true || store.getReviewEvent(stableId).ownerAnswered === true;
    if (!ownerArrived) {
      // timeout -> clear ended state
      run.status = "timed_out_waiting_for_review";
      run.steps.push({ name: "wait_for_owner_answers", status: "timed_out", at: now() });
      return { ok: true as const, run, ended: true, timedOut: true, status: run.status };
    }
    run.steps.push({ name: "wait_for_owner_answers", status: "done", at: now() });

    // 5) wait for accountant sign-off (waitForEvent with timeout)
    run.status = "waiting_for_accountant_signoff";
    // Event: ready for approve (IDs/count only, no record contents).
    await publishCloseEventToQueue(input.eventQueue, {
      name: "close.ready_to_approve",
      companyId: input.companyId,
      closeId: stableId,
      month: input.month,
      openQuestionsCount: 0,
    });
    const acctArrived = input.accountantSignoff === true || store.getReviewEvent(stableId).accountantSignedOff === true;
    if (!acctArrived) {
      run.status = "timed_out_waiting_for_review";
      run.steps.push({ name: "wait_for_accountant_signoff", status: "timed_out", at: now() });
      return { ok: true as const, run, ended: true, timedOut: true, status: run.status };
    }
    run.steps.push({ name: "wait_for_accountant_signoff", status: "done", at: now() });

    // 6) deliver reports (stub)
    await step("deliver_reports", async () => {
      run.status = "delivering_reports";
      run.report = { kind: "monthly_close_report", companyId: input.companyId, month: input.month, deliveredAt: now() };
    });

    run.status = "completed";
    return { ok: true as const, run, ended: true, timedOut: false, status: run.status };
  } catch (e: any) {
    if (e?.code === "authority_stopped") {
      run.status = "waiting_for_owner_answers"; // preserve a clear non-approved/non-completed state
      return { ok: false as const, run, ended: true, timedOut: false, status: "stopped_for_authority", reason: String(e.reason || "not_authorized") };
    }
    throw e;
  } finally {
    coordinator.releaseLock(lockKey);
  }
}
