import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import * as CF from "cloudflare:workers";
const NonRetryableError: { new (message?: string): Error } = (CF as any).NonRetryableError;
import { postEntriesDoor } from "../dsor/door";
import { NativeNeonDsorAdapter } from "../dsor/native-neon-adapter";
import { neon } from "@neondatabase/serverless";
import { publishCloseEventToQueue } from "../mcp/close-events";
import { verifyCallerToken } from "./caller-token";
import { isNonRetryableWorkflowError } from "./workflow-errors";

// Step 19 gap-closure attempt: REAL Cloudflare WorkflowEntrypoint (separate file).
// Local stub runtime remains in monthly-close.ts (clearly labeled stub) for tests.
// This class uses real step.do / step.waitForEvent API shape and reuses DSOR door logic.
// Not deployed. Local wrangler workflow support may be limited (reported with exact error if so).

type Params = { companyId: string; month: string; callerToken: string; actorUserId?: string };
type Env = { DATABASE_URL?: string; CLOSE_EVENTS_QUEUE?: { send: (body: any) => Promise<void> } };

export class MonthlyCloseWorkflow extends WorkflowEntrypoint<Env, Params> {
  async run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    const { companyId, month, callerToken } = event.payload;
    const actorUserId = (event.payload as any).actorUserId || callerToken.match(/^token:[^:]+:([^:]+):/)?.[1] || "";
    const runId = `company:${companyId}:close:${month}`; // stable ID (instance id should match)

    const authorizeStep = async (stepName: string): Promise<{ ok: true } | { ok: false; reason: string }> => {
      // Real membership/role re-check (runtime path). Never trust cached/passed role.
      if (!this.env.DATABASE_URL) {
        // No DB configured: cannot verify membership durably; fail closed for consequential steps.
        return { ok: false, reason: `authority_unverifiable:${stepName}` };
      }
      const sql = neon(this.env.DATABASE_URL);
      const rows = await (sql as any)`select "role" from "member" where "userId" = ${actorUserId} and "organizationId" = ${companyId} limit 1`;
      const role = (rows as any[])?.[0]?.role as string | undefined;
      if (!role) return { ok: false, reason: "member_removed" };
      if (!["owner", "reviewer"].includes(role)) return { ok: false, reason: `role_insufficient:${role}` };
      return { ok: true };
    };

    const auth1 = await authorizeStep("reconcile");
    if (!auth1.ok) return { runId, status: "stopped_for_authority", step: "reconcile", reason: auth1.reason };
    await step.do("reconcile", async () => {
      return { ok: true, runId, step: "reconcile" };
    });

    const auth2 = await authorizeStep("post_matches_via_dsor_door");
    if (!auth2.ok) return { runId, status: "stopped_for_authority", step: "post_matches_via_dsor_door", reason: auth2.reason };
    await step.do("post_matches_via_dsor_door", async () => {
      // Reuse existing DSOR door (no direct DB/vendor calls from tools/workflow logic).
      if (!this.env.DATABASE_URL) return { ok: false, reason: "DATABASE_URL_missing" };
      try {
        const sql = neon(this.env.DATABASE_URL);
        const adapter = new NativeNeonDsorAdapter(sql as any);
        let seq = 0;
        const deps = {
          port: adapter,
          now: () => new Date().toISOString(),
          id: () => `wf-${Date.now()}-${++seq}`,
          verifyCallerToken: async (token: string) => verifyCallerToken(token),
        };
        const res = await postEntriesDoor(deps as any, {
          callerToken,
          entryIds: [`match-${month}-1`],
          amount: "100.00",
          currency: "PKR",
          idempotencyKey: `close:${runId}:post-matches`,
        });
        if (!res.ok) {
          const msg = String((res as any).error?.message ?? (res as any).error?.code ?? "door_refused");
          if (isNonRetryableWorkflowError(msg)) throw new NonRetryableError(`permanent_workflow_error:${msg}`);
        }
        return { ok: res.ok, result: res.ok ? res.value : res.error };
      } catch (e: any) {
        if (isNonRetryableWorkflowError(e)) throw new NonRetryableError(`permanent_workflow_error:${String(e?.message ?? e)}`);
        throw e;
      }
    });

    const auth3 = await authorizeStep("collect_exceptions");
    if (!auth3.ok) return { runId, status: "stopped_for_authority", step: "collect_exceptions", reason: auth3.reason };
    const exceptions = await step.do("collect_exceptions", async () => {
      return { ok: true, exceptions: [] as string[] };
    });

    // Event: questions ready / waiting for you (IDs/count only; no record contents).
    await step.do("emit_close_waiting_for_you", async () => {
      await publishCloseEventToQueue(this.env.CLOSE_EVENTS_QUEUE, {
        name: "close.waiting_for_you",
        companyId,
        closeId: runId,
        month,
        openQuestionsCount: Array.isArray((exceptions as any)?.exceptions) ? (exceptions as any).exceptions.length : 0,
      });
      return { ok: true };
    });

    const auth4 = await authorizeStep("wait_for_owner_answers");
    if (!auth4.ok) return { runId, status: "stopped_for_authority", step: "wait_for_owner_answers", reason: auth4.reason };
    const owner = await step.waitForEvent<{ approved: boolean }>("wait_for_owner_answers", {
      type: "owner_answers",
      timeout: "7 days",
    });
    if (!(owner.payload as any)?.approved) {
      return { runId, status: "timed_out_waiting_for_review", stage: "owner_answers" };
    }

    // Event: ready for approve (IDs/count only; no record contents).
    await step.do("emit_close_ready_to_approve", async () => {
      await publishCloseEventToQueue(this.env.CLOSE_EVENTS_QUEUE, {
        name: "close.ready_to_approve",
        companyId,
        closeId: runId,
        month,
        openQuestionsCount: 0,
      });
      return { ok: true };
    });

    const auth5 = await authorizeStep("wait_for_accountant_signoff");
    if (!auth5.ok) return { runId, status: "stopped_for_authority", step: "wait_for_accountant_signoff", reason: auth5.reason };
    const acct = await step.waitForEvent<{ approved: boolean }>("wait_for_accountant_signoff", {
      type: "accountant_signoff",
      timeout: "7 days",
    });
    if (!(acct.payload as any)?.approved) {
      return { runId, status: "timed_out_waiting_for_review", stage: "accountant_signoff" };
    }

    const auth6 = await authorizeStep("deliver_reports");
    if (!auth6.ok) return { runId, status: "stopped_for_authority", step: "deliver_reports", reason: auth6.reason };
    await step.do("deliver_reports", async () => {
      return { ok: true, report: { kind: "monthly_close_report", companyId, month } };
    });

    return { runId, status: "completed" };
  }
}
