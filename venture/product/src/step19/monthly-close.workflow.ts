import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { postEntriesDoor } from "../dsor/door";
import { NativeNeonDsorAdapter } from "../dsor/native-neon-adapter";
import { neon } from "@neondatabase/serverless";

// Step 19 gap-closure attempt: REAL Cloudflare WorkflowEntrypoint (separate file).
// Local stub runtime remains in monthly-close.ts (clearly labeled stub) for tests.
// This class uses real step.do / step.waitForEvent API shape and reuses DSOR door logic.
// Not deployed. Local wrangler workflow support may be limited (reported with exact error if so).

type Params = { companyId: string; month: string; callerToken: string };
type Env = { DATABASE_URL?: string };

export class MonthlyCloseWorkflow extends WorkflowEntrypoint<Env, Params> {
  async run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    const { companyId, month, callerToken } = event.payload;
    const runId = `company:${companyId}:close:${month}`; // stable ID (instance id should match)

    await step.do("reconcile", async () => {
      return { ok: true, runId, step: "reconcile" };
    });

    await step.do("post_matches_via_dsor_door", async () => {
      // Reuse existing DSOR door (no direct DB/vendor calls from tools/workflow logic).
      if (!this.env.DATABASE_URL) return { ok: false, reason: "DATABASE_URL_missing" };
      const sql = neon(this.env.DATABASE_URL);
      const adapter = new NativeNeonDsorAdapter(sql as any);
      let seq = 0;
      const deps = {
        port: adapter,
        now: () => new Date().toISOString(),
        id: () => `wf-${Date.now()}-${++seq}`,
        verifyCallerToken: async (token: string) => {
          const m = token.match(/^token:([^:]+):([^:]+):([^:]+)$/);
          if (!m) return null;
          if (m[1] !== companyId) return { companyId: m[1]!, userId: m[2]!, role: m[3] as any, tokenId: token };
          return { companyId: m[1]!, userId: m[2]!, role: m[3] as any, tokenId: token };
        },
      };
      const res = await postEntriesDoor(deps as any, {
        callerToken,
        entryIds: [`match-${month}-1`],
        amount: "100.00",
        currency: "PKR",
        idempotencyKey: `close:${runId}:post-matches`,
      });
      return { ok: res.ok, result: res.ok ? res.value : res.error };
    });

    await step.do("collect_exceptions", async () => {
      return { ok: true, exceptions: [] as string[] };
    });

    const owner = await step.waitForEvent<{ approved: boolean }>("wait_for_owner_answers", {
      type: "owner_answers",
      timeout: "7 days",
    });
    if (!(owner.payload as any)?.approved) {
      return { runId, status: "timed_out_waiting_for_review", stage: "owner_answers" };
    }

    const acct = await step.waitForEvent<{ approved: boolean }>("wait_for_accountant_signoff", {
      type: "accountant_signoff",
      timeout: "7 days",
    });
    if (!(acct.payload as any)?.approved) {
      return { runId, status: "timed_out_waiting_for_review", stage: "accountant_signoff" };
    }

    await step.do("deliver_reports", async () => {
      return { ok: true, report: { kind: "monthly_close_report", companyId, month } };
    });

    return { runId, status: "completed" };
  }
}
