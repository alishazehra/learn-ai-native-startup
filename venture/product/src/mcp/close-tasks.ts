// Step 23: task handle/status for long-running close.
// Status is DERIVED (no server-memory task map) so a restart keeps the handle working.
// Sources: Step 19 MonthlyCloseStore run (local/workflow stand-in) or DB close row.

import type { MonthlyCloseStore } from "../step19/monthly-close";

export type CloseTaskStatus = "working" | "input_required" | "completed" | "failed" | "cancelled" | "blocked";

export type CloseTaskView = {
  task_id: string;
  status: CloseTaskStatus;
  reason?: string;
  result?: unknown;
};

function taskId(companyId: string, month: string) {
  return `company:${companyId}:close:${month}`;
}
function parseMonth(taskIdStr: string): string | null {
  const m = taskIdStr.match(/:close:(\d{4}-(0[1-9]|1[0-2]))$/);
  return m?.[1] ?? null;
}

// Persist authority-stop markers in DB when available (durable). In local mode, keep a
// process-local marker ONLY as a fallback for the test double; the real durable path is DB.
const g = globalThis as any;
const localBlocked: Map<string, string> = g.__ledger_close_blocked ?? (g.__ledger_close_blocked = new Map<string, string>());
function blockKey(companyId: string, taskId: string) { return `${companyId}::${taskId}`; }

export function createCloseTask(input: {
  companyId: string;
  userId: string;
  month: string;
  requestId: string;
}): { task_id: string; status: CloseTaskStatus } {
  // Idempotent: handle is deterministic; status derived from source of truth.
  return { task_id: taskId(input.companyId, input.month), status: "working" };
}

export function getCloseTaskFromStore(input: { companyId: string; taskId: string; store: MonthlyCloseStore }): CloseTaskView | null {
  // Company-scope: taskId must belong to company.
  const prefix = `company:${input.companyId}:close:`;
  if (!input.taskId.startsWith(prefix)) return null;
  const month = parseMonth(input.taskId);
  if (!month) return null;
  const run = input.store.getRun(input.taskId);
  const start = (input.store as any).starts?.get?.(input.taskId);
  if (!run && !start) return null;
  const blocked = localBlocked.get(blockKey(input.companyId, input.taskId));
  if (blocked) return { task_id: input.taskId, status: "blocked", reason: blocked };
  if (!run) {
    // Started but no run record yet => working.
    return { task_id: input.taskId, status: "working" };
  }
  const status = deriveStatus(run.status);
  return { task_id: input.taskId, status, ...(status === "failed" ? { reason: "workflow_failed" } : {}) };
}

function deriveStatus(runStatus: string): CloseTaskStatus {
  if (runStatus === "completed") return "completed";
  if (runStatus === "timed_out_waiting_for_review") return "input_required";
  if (runStatus === "waiting_for_owner_answers" || runStatus === "waiting_for_accountant_signoff") return "input_required";
  if (runStatus === "reconciling" || runStatus === "posting_matches" || runStatus === "collecting_exceptions" || runStatus === "delivering_reports") return "working";
  return "working";
}

// Back-compat signature used by tests: derives from global step19 store (local stand-in).
export function getCloseTask(input: { companyId: string; taskId: string }): CloseTaskView | null {
  const store: MonthlyCloseStore | undefined = (globalThis as any).__ledger_step19_store;
  if (!store) return null;
  return getCloseTaskFromStore({ ...input, store });
}

export function stopCloseTaskForAuthority(input: {
  companyId: string;
  taskId: string;
  reason: string;
}): { stopped: boolean } {
  // Mark blocked (durable path would be DB/workflow signal; local fallback is a marker).
  // Only stop if task exists.
  const existing = getCloseTask({ companyId: input.companyId, taskId: input.taskId });
  if (!existing) return { stopped: false };
  if (existing.status === "completed" || existing.status === "failed" || existing.status === "cancelled") return { stopped: false };
  localBlocked.set(blockKey(input.companyId, input.taskId), input.reason);
  return { stopped: true };
}

export async function getCloseTaskFromDb(input: {
  db: { query: (text: string, params?: any[]) => Promise<{ rows: any[] }> };
  companyId: string;
  taskId: string;
}): Promise<CloseTaskView | null> {
  const prefix = `company:${input.companyId}:close:`;
  if (!input.taskId.startsWith(prefix)) return null;
  const month = parseMonth(input.taskId);
  if (!month) return null;
  const r = await input.db.query(
    `select month, status from tenant_closes where company_id=current_setting('app.company_id', true) and month=$1 limit 1`,
    [month],
  );
  const row = r.rows[0] as any;
  if (!row) return null;
  // Map close status to task status (durable, restart-safe).
  let status: CloseTaskStatus = "working";
  if (row.status === "approved") status = "completed";
  else if (row.status === "ready_for_review" || row.status === "waiting_for_review") status = "input_required";
  else status = "working";
  return { task_id: input.taskId, status };
}

export function _resetCloseTasksForTests() { localBlocked.clear(); }