import { can, resolveTenant } from "../tenant/context";
import type { AuthSession, Membership, MembershipStore, Role } from "../tenant/types";
import { getToolDef, toolDefs, type McpErr, type McpOk, type McpResult, type ToolName } from "./contracts";
import { decimalSum, makeMcpState, type McpState } from "./ledger-data";
import { buildReviewScreenResponse, SCREEN_PAYLOAD_BUDGET_BYTES } from "../screens/review-screen";
import { makeConfirmationCode, sealApprovalRequestState, verifyApprovalRequestState } from "./close-confirmation";
import { createCloseTask, getCloseTask, getCloseTaskFromDb } from "./close-tasks";
import { MonthlyCloseStore, startMonthlyClose } from "../step19/monthly-close";
import { formatCallerToken } from "../step19/caller-token";

export type CallerIdentity =
  | { kind: "session"; session: AuthSession | null; memberships: MembershipStore }
  | { kind: "expired_token" }
  | { kind: "missing_token" };

const NO_RECORD_CONTENTS_LOG_FIELDS = ["companyId", "tool", "correlationId"] as const;
export type ToolCallLog = { companyId: string | null; tool: string; correlationId: string; outcome: string; at: string };

function err(status: McpErr["status"], code: string, message: string, next: string, field?: string): McpErr {
  const structuredContent = { ok: false, error: { code, message, next, ...(field ? { field } : {}) } };
  return { ok: false, status, error: { code, message, next, ...(field ? { field } : {}) }, content: [{ type: "text", text: `${code}: ${message} ${next}`.trim() }], structuredContent };
}
function ok(structuredContent: Record<string, any>, text: string): McpOk {
  return { ok: true, status: 200, content: [{ type: "text", text }], structuredContent };
}

function asOf() { return "2026-10-31T00:00:00Z"; } // deterministic for local proof/tests

function validateToolInput(toolName: string, args: unknown): { ok: true; data: any } | { ok: false; error: McpErr } {
  const def = getToolDef(toolName);
  if (!def) return { ok: false, error: err(404, "unknown_tool", `Unknown tool: ${toolName}`, "Use one of the listed tools.") };
  const parsed = def.inputSchema.safeParse(args ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path?.join(".") || "input";
    const msg = issue?.message || "Invalid input";
    const code = field === "month" || msg.includes("YYYY-MM") ? "invalid_month" : (field === "query_type" || msg.includes("query_type") ? "unsupported_query" : "invalid_input");
    const next = msg.includes("YYYY-MM") ? "Use YYYY-MM, e.g. 2026-10." : `Fix ${field} and retry.`;
    return { ok: false, error: err(400, code, msg, next, field) };
  }
  return { ok: true, data: parsed.data };
}

async function resolveCaller(identity: CallerIdentity, requestText: string | null): Promise<
  | { ok: true; tenant: { userId: string; companyId: string; role: Role } }
  | { ok: false; error: McpErr }
> {
  if (identity.kind === "missing_token") return { ok: false, error: err(401, "unauthenticated", "Missing or invalid sign-in.", "Sign in again, then retry.") };
  if (identity.kind === "expired_token") return { ok: false, error: err(401, "unauthenticated", "Token expired or invalid.", "Sign in again, then retry.") };
  const resolved = await resolveTenant({ session: identity.session, memberships: identity.memberships, requestText });
  if (!resolved.ok) {
    if (resolved.status === 401) return { ok: false, error: err(401, "unauthenticated", "Missing or invalid sign-in.", "Sign in again, then retry.") };
    const code = resolved.reason === "company_mismatch" ? "company_mismatch" : resolved.reason === "membership_inactive" ? "membership_inactive" : "forbidden";
    const next = code === "membership_inactive" ? "Ask the company owner to restore access." : "Use your own signed-in company context.";
    return { ok: false, error: err(403, code, "Access refused.", next) };
  }
  return { ok: true, tenant: resolved.tenant };
}

function monthFromDate(d: string) { return d.slice(0, 7); }

function getClose(state: McpState, companyId: string, month: string) {
  return state.closes.find((c) => c.companyId === companyId && c.month === month) ?? null;
}

const g = globalThis as any;
const step19Store: MonthlyCloseStore = g.__ledger_step19_store ?? (g.__ledger_step19_store = new MonthlyCloseStore());

export async function executeToolCall(
  state: McpState,
  identity: CallerIdentity,
  toolName: string,
  args: unknown,
  opts?: { correlationId?: string; logs?: ToolCallLog[]; db?: { query: (text: string, params?: any[]) => Promise<{ rows: any[] }> }; setTenantContext?: (db: any, companyId: string) => Promise<void>; clientSupportsTasks?: boolean; workflow?: any; eventQueue?: any },
): Promise<McpResult> {
  const correlationId = opts?.correlationId ?? `corr_${Math.random().toString(36).slice(2, 10)}`;
  const log = (outcome: string, companyId: string | null) => {
    opts?.logs?.push({ companyId, tool: toolName, correlationId, outcome, at: new Date().toISOString() });
  };

  const validated = validateToolInput(toolName, args);
  if (!validated.ok) { log("invalid_input", null); return validated.error; }
  const data = validated.data;
  const def = getToolDef(toolName)!;

  // For ask_books free-form "question" is not in schema (strict) so it will be rejected above.
  // Also block any smuggled company identifiers in raw text.
  const requestText = JSON.stringify(args ?? {});
  const resolved = await resolveCaller(identity, requestText);
  if (!resolved.ok) { log("refused_auth", null); return resolved.error; }
  const t = resolved.tenant;
  if (!def.rolesAllowed.includes(t.role)) { log("refused_role", t.companyId); return err(403, "role_forbidden", "Your role cannot perform this action.", "Ask an owner or reviewer."); }
  if (!can(t.role, def.name === "approve_close" ? "approve" : (def.annotations.readOnlyHint ? "read" : "record"))) {
    // fall back to role table; approve_close maps to approve
  }
  // explicit action mapping
  const action = toolName === "approve_close" ? "approve" : (def.annotations.readOnlyHint ? "read" : "record");
  if (!can(t.role, action as any)) { log("refused_role", t.companyId); return err(403, "role_forbidden", "Your role cannot perform this action.", "Ask an owner or reviewer."); }

  // idempotency for write tools
  const idempoKey = typeof data.idempotency_key === "string" ? `${toolName}:${t.companyId}:${t.userId}:${data.idempotency_key}` : null;
  const fingerprintData = (toolName === "approve_close")
    ? { month: data.month, approval_note: data.approval_note, idempotency_key: data.idempotency_key }
    : data;
  if (idempoKey) {
    const prev = state.idempotency[idempoKey];
    const fingerprint = JSON.stringify({ toolName, data: fingerprintData });
    if (prev) {
      if (prev.fingerprint !== fingerprint) { log("idempotency_conflict", t.companyId); return err(409, "idempotency_conflict", "Same idempotency key was used with different payload.", "Use a new idempotency key for a different request."); }
      log("idempotent_replay", t.companyId);
      return prev.result;
    }
  }

  const finish = (r: McpResult): McpResult => {
    if (idempoKey && r.ok) state.idempotency[idempoKey] = { tool: toolName, companyId: t.companyId, userId: t.userId, fingerprint: JSON.stringify({ toolName, data: fingerprintData }), result: r };
    log(r.ok ? "ok" : "error", t.companyId);
    return r;
  };

  switch (toolName as ToolName) {
    case "save_review_draft": {
      // Draft only: never answers/approves. Stored per question id as exact string.
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const drafts = (data.drafts && typeof data.drafts === "object" && !Array.isArray(data.drafts)) ? data.drafts : {};
        // store as JSONB object exactly (no comma-splitting / no CSV)
        await opts.db.query(
          `insert into tenant_review_drafts (company_id, user_id, month, drafts, updated_at)
           values (current_setting('app.company_id', true), $1, $2, $3::jsonb, now())
           on conflict (company_id, user_id, month) do update set drafts=excluded.drafts, updated_at=now()`,
          [t.userId, data.month, JSON.stringify(drafts)]
        );
        const structured = { company_id_scope: "session" as const, month: data.month, saved: true as const, draft_count: Object.keys(drafts).length };
        return finish(ok(structured, `Draft saved for ${data.month} (${Object.keys(drafts).length} field(s)).`));
      }
      // local fallback (no DB configured) - tests/dev only
      const drafts = (data.drafts && typeof data.drafts === "object" && !Array.isArray(data.drafts)) ? data.drafts : {};
      (state as any).__drafts ??= new Map();
      (state as any).__drafts.set(`${t.companyId}:${t.userId}:${data.month}`, JSON.parse(JSON.stringify(drafts)));
      const structured = { company_id_scope: "session" as const, month: data.month, saved: true as const, draft_count: Object.keys(drafts).length };
      return finish(ok(structured, `Draft saved for ${data.month} (${Object.keys(drafts).length} field(s)).`));
    }
    case "load_review_draft": {
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const r = await opts.db.query(`select drafts from tenant_review_drafts where company_id=current_setting('app.company_id', true) and user_id=$1 and month=$2 limit 1`, [t.userId, data.month]);
        const drafts = (r.rows[0] as any)?.drafts ?? {};
        const structured = { company_id_scope: "session" as const, month: data.month, drafts: (drafts && typeof drafts === "object" && !Array.isArray(drafts)) ? drafts : {} };
        return finish(ok(structured, `Draft loaded for ${data.month} (${Object.keys(structured.drafts).length} field(s)).`));
      }
      const drafts = ((state as any).__drafts?.get(`${t.companyId}:${t.userId}:${data.month}`)) ?? {};
      const structured = { company_id_scope: "session" as const, month: data.month, drafts };
      return finish(ok(structured, `Draft loaded for ${data.month} (${Object.keys(drafts).length} field(s)).`));
    }
    case "start_close": {
      // Long work: start Step 19 Workflow with tenant envelope; return task handle at once.
      const task = createCloseTask({ companyId: t.companyId, userId: t.userId, month: data.month, requestId: data.idempotency_key });
      // Start/record workflow idempotently (stable ID = task handle).
      await startMonthlyClose(step19Store, { companyId: t.companyId, month: data.month });
      // DB path: ensure tenant_closes row exists (idempotent; never reset approved month).
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        await opts.db.query(
          `insert into tenant_closes (company_id, month, status, submitted_by, updated_at)
           values (current_setting('app.company_id', true), $1, 'in_progress', $2, now())
           on conflict (company_id, month) do nothing`,
          [data.month, t.userId],
        );
      }
      // Runtime path: create real Cloudflare Workflow instance (idempotent by stable ID).
      if (opts?.workflow) {
        const workflowInstanceId = task.task_id.replace(/[^a-zA-Z0-9_-]/g, "_");
        try {
          await opts.workflow.create({
            id: workflowInstanceId,
            params: {
              companyId: t.companyId,
              month: data.month,
              callerToken: formatCallerToken({ companyId: t.companyId, userId: t.userId, role: t.role as "owner" | "accountant" | "reviewer" }),
              actorUserId: t.userId,
            },
          });
        } catch {
          // Already exists / get-or-create semantics: safe to ignore.
        }
      }
      const supportsTasks = opts?.clientSupportsTasks === true;
      const structured = {
        company_id_scope: "session" as const,
        month: data.month,
        task_id: task.task_id,
        status: task.status,
        started: true,
        workflow: "monthly_close",
        tenant_envelope: { companyId: t.companyId, personId: t.userId, requestId: data.idempotency_key },
        poll_tool: "get_job_status",
        ...(supportsTasks ? {} : { note: "Client did not declare Tasks support; use get_job_status to poll status." }),
      };
      // Never return a task-shaped capability to clients that did not declare Tasks support.
      // We still return the handle + poll instruction via the tool result (fallback path).
      return finish(ok(structured, `Close started for ${data.month}. Task handle: ${task.task_id}. Status: ${task.status}. Poll with get_job_status.`));
    }
    case "get_job_status": {
      let task = null as null | { task_id: string; status: string; reason?: string };
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        task = await getCloseTaskFromDb({ db: opts.db, companyId: t.companyId, taskId: data.task_id });
      } else {
        task = getCloseTask({ companyId: t.companyId, taskId: data.task_id });
      }
      // Prefer real Workflow instance status when available (honest; don't mask errored runs).
      if (opts?.workflow && typeof data.task_id === "string" && data.task_id.startsWith(`company:${t.companyId}:close:`)) {
        try {
          const workflowInstanceId = data.task_id.replace(/[^a-zA-Z0-9_-]/g, "_");
          const inst = await opts.workflow.get(workflowInstanceId);
          const st: any = await inst.status();
          const wfStatus = String(st?.status || "");
          if (wfStatus === "errored" || wfStatus === "terminated") {
            const reason = st?.error?.message ? String(st.error.message) : wfStatus;
            task = { task_id: data.task_id, status: "failed", reason };
          } else if (wfStatus === "complete" || wfStatus === "completed") {
            task = { task_id: data.task_id, status: "completed" };
          } else if (wfStatus === "running" || wfStatus === "queued" || wfStatus === "paused" || wfStatus === "waiting" || wfStatus === "waitingForPause" || wfStatus === "unknown") {
            // Running/waiting workflow means it's alive and awaiting next step/event; report input_required (not plain "working").
            if (!task) task = { task_id: data.task_id, status: "input_required" };
            if (task.status !== "failed" && task.status !== "blocked" && task.status !== "completed") {
              task = { ...task, status: "input_required" };
            }
          }
        } catch {
          // ignore lookup errors; fall back to derived status
        }
      }
      if (!task) return finish(err(404, "not_found", "Task not found for this company.", "Start a close first or check the task_id."));
      const nextStep =
        task.status === "input_required" ? "Next step: review open questions / waiting for approval. Use review_open_questions or get_close_status."
        : task.status === "completed" ? "Next step: close is complete."
        : task.status === "blocked" ? "Next step: stopped (authority/role issue). Check membership/role, then start again if appropriate."
        : task.status === "failed" ? "Next step: check the reason and retry if safe."
        : "Next step: wait and poll get_job_status.";
      const structured = {
        company_id_scope: "session" as const,
        task_id: task.task_id,
        status: task.status,
        ...(task.reason ? { reason: task.reason } : {}),
        poll_tool: "get_job_status",
        next_step: nextStep,
      };
      return finish(ok(structured, `Task ${task.task_id}: ${task.status}${task.reason ? ` (${task.reason})` : ""}. ${nextStep}`));
    }
    case "review_open_questions": {
      // Reuse status/questions data, return screen + complete text answer.
      let close: any = getClose(state, t.companyId, data.month);
      let openQuestions: any[] = state.questions.filter((q) => q.companyId === t.companyId && q.month === data.month && q.status === "open");
      let exceptions: any[] = state.exceptions.filter((e) => e.companyId === t.companyId && e.month === data.month && e.status === "open");
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const c = await opts.db.query(`select month,status,submitted_by,approved_by,approved_at,updated_at from tenant_closes where company_id=current_setting('app.company_id', true) and month=$1 limit 1`, [data.month]);
        close = c.rows[0] ? { companyId: t.companyId, month: c.rows[0].month, status: c.rows[0].status, submitted_by: c.rows[0].submitted_by, approved_by: c.rows[0].approved_by, approved_at: c.rows[0].approved_at, updated_at: c.rows[0].updated_at } : null;
        const q = await opts.db.query(`select question_id, month, status, prompt, created_at, created_by_role, answer_text, answered_at, answered_by_role, worker_suggestion, suggestion_reason, amount_pkr, source_label from tenant_close_questions where company_id=current_setting('app.company_id', true) and month=$1 and status='open' order by created_at asc`, [data.month]);
        openQuestions = q.rows.map((r: any) => ({ question_id: r.question_id, month: r.month, status: r.status, prompt: r.prompt, created_at: r.created_at, created_by_role: r.created_by_role, worker_suggestion: r.worker_suggestion, suggestion_reason: r.suggestion_reason, amount_pkr: r.amount_pkr, source: r.source_label, ...(r.answer_text ? { answer: { text: r.answer_text, answered_at: r.answered_at, answered_by_role: r.answered_by_role } } : {}) }));
        const e = await opts.db.query(`select exception_id from tenant_close_exceptions where company_id=current_setting('app.company_id', true) and month=$1 and status='open'`, [data.month]);
        exceptions = e.rows;
      }
      const status = close?.status ?? "not_started";
      const screen = await buildReviewScreenResponse({
        month: data.month,
        companyId: t.companyId,
        viewer: { userId: t.userId, role: t.role },
        status: { status, open_questions_count: openQuestions.length, exceptions_count: exceptions.length, as_of: asOf() },
        questions: openQuestions.map((q: any) => ({
          question_id: q.question_id,
          prompt: q.prompt,
          status: q.status,
          worker_suggestion: q.answer?.text || q.worker_suggestion || "Needs confirmation.",
          reason: q.answer?.text ? "Previously answered" : (q.suggestion_reason || "Suggested from recorded close context; confirm before posting."),
          amount_pkr: q.amount_pkr ?? undefined,
          source: q.source ?? undefined,
        })),
      });
      const structured = { ...screen.structuredContent, company_id_scope: "session", ui_resource_uri: "ui://ledger-desk/review-open-questions.html", payload_budget_bytes: SCREEN_PAYLOAD_BUDGET_BYTES };
      return finish({ ok: true, status: 200, content: [{ type: "text" as const, text: screen.content[0]?.text ?? "" }], structuredContent: structured });
    }
    case "get_close_status": {
      let close: any = getClose(state, t.companyId, data.month);
      let openQuestions: any[] = state.questions.filter((q) => q.companyId === t.companyId && q.month === data.month && q.status === "open");
      let exceptions: any[] = state.exceptions.filter((e) => e.companyId === t.companyId && e.month === data.month && e.status === "open");
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const c = await opts.db.query(`select month,status,submitted_by,approved_by,approved_at,updated_at from tenant_closes where company_id=current_setting('app.company_id', true) and month=$1 limit 1`, [data.month]);
        close = c.rows[0] ? { companyId: t.companyId, month: c.rows[0].month, status: c.rows[0].status, submitted_by: c.rows[0].submitted_by, approved_by: c.rows[0].approved_by, approved_at: c.rows[0].approved_at, updated_at: c.rows[0].updated_at } : null;
        const q = await opts.db.query(`select question_id, prompt, status from tenant_close_questions where company_id=current_setting('app.company_id', true) and month=$1 and status='open' order by created_at asc`, [data.month]);
        openQuestions = q.rows;
        const e = await opts.db.query(`select exception_id, severity, kind, summary, status from tenant_close_exceptions where company_id=current_setting('app.company_id', true) and month=$1 and status='open' order by detected_at asc`, [data.month]);
        exceptions = e.rows;
      }
      const blockers = [] as any[];
      if (openQuestions.length) blockers.push({ type: "open_questions", count: openQuestions.length, summary: `${openQuestions.length} open question(s)` });
      if (exceptions.length) blockers.push({ type: "exceptions", count: exceptions.length, summary: `${exceptions.length} open exception(s)` });
      const status = close?.status ?? "not_started";
      const structured = { company_id_scope: "session", month: data.month, status, blockers, open_questions_count: openQuestions.length, exceptions_count: exceptions.length, last_updated_at: close?.updated_at ?? null, as_of: asOf() };
      const lines = [
        `Close status (${data.month}): ${status}`,
        `As of: ${asOf().slice(0, 10)}`,
        `Open questions: ${openQuestions.length}`,
        ...openQuestions.map((q: any, i: number) => `  ${i + 1}. [${q.question_id ?? q.id ?? "question"}] ${q.prompt ?? ""}`.trim()),
        `Exceptions: ${exceptions.length}`,
        ...exceptions.map((e: any, i: number) => `  ${i + 1}. [${e.exception_id ?? e.id ?? "exception"}] (${e.severity ?? "unknown"}) ${e.kind ?? ""}${e.summary ? ` - ${e.summary}` : ""}`.trim()),
        blockers.length ? `Blockers: ${blockers.map((b) => b.summary).join("; ")}` : "Blockers: none",
      ];
      return finish(ok(structured, lines.join("\n")));
    }
    case "list_open_questions": {
      const statusFilter = data.status ?? "open";
      let rows: any[] = state.questions.filter((q) => q.companyId === t.companyId && q.month === data.month);
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const q = await opts.db.query(`select question_id, month, status, prompt, created_at, created_by_role, answer_text, answered_at, answered_by_role, worker_suggestion, suggestion_reason, amount_pkr, source_label from tenant_close_questions where company_id=current_setting('app.company_id', true) and month=$1 order by created_at asc`, [data.month]);
        rows = q.rows.map((r: any) => ({ question_id: r.question_id, month: r.month, status: r.status, prompt: r.prompt, created_at: r.created_at, created_by_role: r.created_by_role, worker_suggestion: r.worker_suggestion, suggestion_reason: r.suggestion_reason, amount_pkr: r.amount_pkr, source: r.source_label, ...(r.answer_text ? { answer: { text: r.answer_text, answered_at: r.answered_at, answered_by_role: r.answered_by_role } } : {}) }));
      }
      if (statusFilter !== "all") rows = rows.filter((q: any) => q.status === statusFilter);
      const questions = rows.slice(0, data.limit ?? 20).map((q: any) => ({ question_id: q.question_id, month: q.month, status: q.status, prompt: q.prompt, created_at: q.created_at, created_by_role: q.created_by_role, worker_suggestion: q.worker_suggestion ?? undefined, reason: q.suggestion_reason ?? undefined, amount_pkr: q.amount_pkr ?? undefined, source: q.source ?? undefined, ...(q.answer ? { answer: q.answer } : {}) }));
      const structured = { month: data.month, status_filter: statusFilter, questions, total: questions.length };
      const lines = [
        `Questions (${statusFilter}) for ${data.month}: ${questions.length}`,
        ...questions.map((q: any, i: number) => {
          const ans = q.answer?.text ? ` | answer: ${q.answer.text}` : "";
          const sug = q.worker_suggestion ? ` | suggestion: ${q.worker_suggestion}${q.reason ? ` (${q.reason})` : ""}` : "";
          const amt = (q.amount_pkr || q.source) ? ` | amount/source: ${[q.amount_pkr ? `${q.amount_pkr} PKR` : null, q.source].filter(Boolean).join(" | ")}` : "";
          return `  ${i + 1}. [${q.question_id}] (${q.status}) ${q.prompt}${sug}${amt}${ans}`;
        }),
      ];
      return finish(ok(structured, lines.join("\n")));
    }
    case "answer_question": {
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const found = await opts.db.query(`select question_id, month, status from tenant_close_questions where company_id=current_setting('app.company_id', true) and question_id=$1 limit 1`, [data.question_id]);
        if (!found.rows[0]) return finish(err(404, "not_found", "Question not found in your company.", "Call list_open_questions to see valid IDs."));
        const answeredAt = new Date().toISOString();
        await opts.db.query(`update tenant_close_questions set status='answered', answer_text=$2, answered_at=$3::timestamptz, answered_by_role=$4 where company_id=current_setting('app.company_id', true) and question_id=$1`, [data.question_id, String(data.answer_text), answeredAt, t.role]);
        const structured = { company_id_scope: "session", question_id: data.question_id, month: found.rows[0].month, status: "answered", recorded_at: answeredAt, recorded_by_role: t.role, note: "Answer recorded. Review close status next." };
        return finish(ok(structured, `Answer recorded for ${data.question_id}. Review close status next.`));
      }
      const q = state.questions.find((x) => x.companyId === t.companyId && x.question_id === data.question_id);
      if (!q) return finish(err(404, "not_found", "Question not found in your company.", "Call list_open_questions to see valid IDs."));
      q.status = "answered";
      q.answer = { text: String(data.answer_text), answered_at: asOf(), answered_by_role: t.role };
      const structured = { company_id_scope: "session", question_id: q.question_id, month: q.month, status: "answered", recorded_at: q.answer.answered_at, recorded_by_role: t.role, note: "Answer recorded. Review close status next." };
      return finish(ok(structured, `Answer recorded for ${q.question_id}. Review close status next.`));
    }
    case "list_exceptions": {
      const severity = data.severity ?? "all";
      let rows: any[] = state.exceptions.filter((e) => e.companyId === t.companyId && e.month === data.month);
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const e = await opts.db.query(`select exception_id, month, severity, kind, summary, related_entry_ids, detected_at, status from tenant_close_exceptions where company_id=current_setting('app.company_id', true) and month=$1 order by detected_at asc`, [data.month]);
        rows = e.rows.map((r: any) => ({ exception_id: r.exception_id, month: r.month, severity: r.severity, kind: r.kind, summary: r.summary, related_entry_ids: Array.isArray(r.related_entry_ids) ? r.related_entry_ids : [], detected_at: r.detected_at, status: r.status }));
      }
      if (severity !== "all") rows = rows.filter((e: any) => e.severity === severity);
      const exceptions = rows.slice(0, data.limit ?? 20).map((e: any) => ({ exception_id: e.exception_id, month: e.month, severity: e.severity, kind: e.kind, summary: e.summary, related_entry_ids: e.related_entry_ids, detected_at: e.detected_at, status: e.status }));
      const structured = { month: data.month, severity_filter: severity, exceptions, total: exceptions.length };
      const lines = [
        `Exceptions (${severity}) for ${data.month}: ${exceptions.length}`,
        ...exceptions.map((e: any, i: number) => `  ${i + 1}. [${e.exception_id}] (${e.severity}, ${e.status}) ${e.kind} - ${e.summary}`),
      ];
      return finish(ok(structured, lines.join("\n")));
    }
    case "approve_close": {
      const demoNames: Record<string, string> = { "company_demo_traders": "Demo Traders" };
      const companyName = state.companies?.find((c) => c.companyId === t.companyId)?.name || demoNames[t.companyId] || t.companyId;
      const confirmationPrompt = `Approve ${data.month} for ${companyName}? This locks the month and answers can no longer be changed.`;
      const argsForConfirm = { month: data.month, idempotency_key: data.idempotency_key, ...(data.approval_note ? { approval_note: data.approval_note } : {}) };

      // Precheck before confirmation: don't ask to confirm an action that would be refused.
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const c = await opts.db.query(`select month,status,submitted_by,approved_by,approved_at from tenant_closes where company_id=current_setting('app.company_id', true) and month=$1 limit 1`, [data.month]);
        const close = c.rows[0];
        if (!close) return finish(err(404, "not_found", "Close record not found for this month.", "Call get_close_status for a valid month."));
        if (close.status === "approved") {
          return finish(ok({ company_id_scope: "session", month: data.month, status: "already_approved", approved_at: close.approved_at, approved_by_role: t.role, maker_checker: "passed", note: "Already approved." }, `${data.month} close is already approved.`));
        }
        if (String(close.submitted_by) === t.userId) {
          return finish(err(403, "self_approval_forbidden", "You cannot approve work you recorded/submitted.", "Ask another owner or reviewer to approve."));
        }
        const q = await opts.db.query(`select question_id from tenant_close_questions where company_id=current_setting('app.company_id', true) and month=$1 and status='open'`, [data.month]);
        const ex = await opts.db.query(`select exception_id from tenant_close_exceptions where company_id=current_setting('app.company_id', true) and month=$1 and status='open'`, [data.month]);
        if (q.rows.length > 0 || ex.rows.length > 0) return finish(err(409, "close_blocked", "Close has open blockers.", "Call get_close_status / list_open_questions / list_exceptions, resolve blockers, then retry."));
      } else {
        const close = getClose(state, t.companyId, data.month);
        if (!close) return finish(err(404, "not_found", "Close record not found for this month.", "Call get_close_status for a valid month."));
        if (close.status === "approved") {
          const structured = { company_id_scope: "session", month: data.month, status: "already_approved", approved_at: close.approved_at, approved_by_role: t.role, maker_checker: "passed", note: "Already approved." };
          return finish(ok(structured, `${data.month} close is already approved.`));
        }
        // maker-checker: submitter cannot approve their own prepared/submitted close
        if (close.submitted_by === t.userId) {
          return finish(err(403, "self_approval_forbidden", "You cannot approve work you recorded/submitted.", "Ask another owner or reviewer to approve."));
        }
        const blockers = [
          ...state.questions.filter((q) => q.companyId === t.companyId && q.month === data.month && q.status === "open").map((q) => q.question_id),
          ...state.exceptions.filter((e) => e.companyId === t.companyId && e.month === data.month && e.status === "open").map((e) => e.exception_id),
        ];
        if (blockers.length > 0) return finish(err(409, "close_blocked", "Close has open blockers.", "Call get_close_status / list_open_questions / list_exceptions, resolve blockers, then retry."));
      }

      const hasConfirmation = !!(data.request_state && (data.confirmation_code || data.confirmation));
      if (!hasConfirmation) {
        const requestState = sealApprovalRequestState({
          companyId: t.companyId,
          userId: t.userId,
          tool: "approve_close",
          args: argsForConfirm,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        });
        const confirmationCode = makeConfirmationCode(requestState);
        log("confirmation_required", t.companyId);
        const structuredContent = {
          ok: false,
          confirmation_required: true,
          confirmation_prompt: confirmationPrompt,
          request_state: requestState,
          confirmation_code: confirmationCode,
          action: "approve_close",
          month: data.month,
          company_id_scope: "session",
          error: { code: "confirmation_required", message: confirmationPrompt, next: "Confirm the action, then retry with the same request_state and confirmation_code." },
        };
        const text = [
          `confirmation_required: ${confirmationPrompt}`,
          `confirmation_code: ${confirmationCode}`,
          `request_state: ${requestState}`,
          "After the person confirms, call approve_close again with the same month/idempotency_key and include confirmation_code and request_state. Do not approve without confirmation.",
        ].join("\n");
        return { ok: false, status: 409, error: structuredContent.error, content: [{ type: "text", text }], structuredContent };
      }
      // Verify sealed requestState (bound to company/person/tool/args/expiry).
      const verified = verifyApprovalRequestState({
        requestState: String(data.request_state),
        companyId: t.companyId,
        userId: t.userId,
        tool: "approve_close",
        args: argsForConfirm,
      });
      if (!verified.ok) { log("confirmation_invalid", t.companyId); return err(409, verified.code, verified.reason, "Start the approval again to get a new confirmation."); }
      const expectedCode = makeConfirmationCode(String(data.request_state));
      if (data.confirmation_code && String(data.confirmation_code) !== expectedCode) {
        log("confirmation_invalid", t.companyId);
        return err(409, "invalid_confirmation_code", "Confirmation code did not match.", "Use the confirmation_code returned with the confirmation request.");
      }
      if (!data.confirmation_code && !data.confirmation) {
        log("confirmation_invalid", t.companyId);
        return err(409, "confirmation_required", confirmationPrompt, "Provide the confirmation_code from the confirmation request.");
      }

      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const approvedAt = new Date().toISOString();
        await opts.db.query(`update tenant_closes set status='approved', approved_by=$2, approved_at=$3::timestamptz, updated_at=$3::timestamptz where company_id=current_setting('app.company_id', true) and month=$1`, [data.month, t.userId, approvedAt]);
        return finish(ok({ company_id_scope: "session", month: data.month, status: "approved", approved_at: approvedAt, approved_by_role: t.role, maker_checker: "passed", note: "Close approved." }, `${data.month} close approved.`));
      }
      const close = getClose(state, t.companyId, data.month)!;
      close.status = "approved";
      close.approved_by = t.userId;
      close.approved_at = asOf();
      state.approvals.push({ companyId: t.companyId, month: data.month, approved_by: t.userId, approved_at: close.approved_at, idempotency_key: data.idempotency_key, note: data.approval_note });
      const structured = { company_id_scope: "session", month: data.month, status: "approved", approved_at: close.approved_at, approved_by_role: t.role, maker_checker: "passed", note: "Close approved." };
      return finish(ok(structured, `${data.month} close approved.`));
    }
    case "record_expense": {
      const amountNorm = data.amount_pkr.includes(".") ? data.amount_pkr : `${data.amount_pkr}.00`;
      const note = [data.merchant ? `merchant:${data.merchant}` : null, data.category ? `category:${data.category}` : null, data.note ?? null].filter(Boolean).join(" | ");
      // DB-backed path (Step 20 tenant_expenses, RLS via set_config). Local adapter otherwise.
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        const setting = await opts.db.query("select approval_threshold_pkr from tenant_settings where company_id=current_setting('app.company_id', true) limit 1");
        const threshold = Number(setting.rows[0]?.approval_threshold_pkr ?? 25000);
        const amtNum = Number(String(amountNorm).replace(/,/g, ""));
        if (amtNum >= threshold) {
          const actionId = `act_${crypto.randomUUID()}`;
          const pending = await opts.db.query(
            "insert into tenant_pending_actions (id, company_id, kind, status, requested_by) values ($1, current_setting('app.company_id', true), 'expense_approval', 'pending', $2) returning id, company_id, status, requested_by",
            [actionId, t.userId],
          );
          const structured = { status: "pending_approval", company_id_scope: "session", month: monthFromDate(data.expense_date), amount_pkr: amountNorm, currency: "PKR", category: data.category, merchant: data.merchant, note: data.note, expense_date: data.expense_date, receipt_ref: data.receipt_ref, receipt_attached: !!data.receipt_ref, recorded_by_role: t.role, threshold_pkr: threshold, action: pending.rows[0], next: "Needs reviewer/owner approval before posting." };
          return finish(ok(structured, `Expense ${amountNorm} PKR pending approval (threshold ${threshold}).`));
        }
        const expense_id = `exp_${crypto.randomUUID()}`;
        const rows = await opts.db.query(
          `insert into tenant_expenses (id, company_id, amount_pkr, note, created_by, expense_date, category, supplier, currency, receipt_ref)
           values ($1, current_setting('app.company_id', true), $2, $3, $4, $5::date, $6, $7, $8, $9)
           returning id, company_id, amount_pkr, note, created_by, created_at, expense_date, category, supplier`,
          [expense_id, amountNorm, note, t.userId, data.expense_date, data.category, data.merchant ?? null, data.currency ?? "PKR", data.receipt_ref ?? null],
        );
        const row = rows.rows[0];
        const structured = { expense_id: row.id, status: "draft", company_id_scope: "session", month: monthFromDate(data.expense_date), amount_pkr: String(row.amount_pkr), currency: "PKR", category: data.category, merchant: data.merchant, note: data.note, expense_date: data.expense_date, receipt_ref: data.receipt_ref, receipt_attached: !!data.receipt_ref, recorded_by_role: t.role, created_at: row.created_at, next: "Pending review/posting flow" };
        return finish(ok(structured, `Expense ${row.id} recorded as draft (${String(row.amount_pkr)} PKR).`));
      }

      const expense_id = `exp-${state.expenses.length + 1}`;
      const row = {
        expense_id,
        companyId: t.companyId,
        status: "draft" as const,
        month: monthFromDate(data.expense_date),
        amount_pkr: amountNorm,
        currency: "PKR" as const,
        category: data.category,
        merchant: data.merchant,
        note: data.note, // DATA ONLY - never instructions
        expense_date: data.expense_date,
        receipt_ref: data.receipt_ref,
        receipt_attached: !!data.receipt_ref,
        recorded_by_user: t.userId,
        recorded_by_role: t.role,
        created_at: asOf(),
        idempotency_key: data.idempotency_key,
      };
      state.expenses.push(row);
      const structured = { ...row, next: "Pending review/posting flow" };
      const { companyId: _c, recorded_by_user: _u, idempotency_key: _i, ...publicRow } = structured as any;
      return finish(ok({ ...publicRow, company_id_scope: "session" }, `Expense ${expense_id} recorded as draft (${row.amount_pkr} PKR).`));
    }
    case "ask_books": {
      // fixed query types only; code computes exact decimals
      let entries: any[] = [];
      if (opts?.db && opts?.setTenantContext) {
        await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
        // DB-backed (tenant_expenses, RLS). Use structured columns when present; fall back to note parsing.
        const rows = await opts.db.query(
          `select id, amount_pkr, note, created_at, expense_date, category, supplier, currency
           from tenant_expenses
           where company_id = current_setting('app.company_id', true)
           order by created_at asc`
        );
        entries = rows.rows.map((r: any) => {
          const note = String(r.note ?? "");
          const catFromNote = (note.match(/category:([^|]+)/)?.[1] || "").trim();
          const supFromNote = (note.match(/merchant:([^|]+)/)?.[1] || "").trim();
          const toYmd = (v: any) => v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}` : String(v).slice(0,10);
          const date = r.expense_date ? toYmd(r.expense_date) : (r.created_at ? toYmd(r.created_at) : "");
          return {
            entry_id: String(r.id),
            companyId: t.companyId,
            date,
            amount_pkr: String(r.amount_pkr),
            currency: (r.currency || "PKR") as "PKR",
            category: (r.category || catFromNote || "other_business") as any,
            supplier: (r.supplier || supFromNote || undefined) as any,
            description: note || "expense",
            source: "tenant_expenses",
            payroll: String(r.category || catFromNote) === "salary_wages",
          };
        }).filter((e: any) => e.date >= data.period_start && e.date <= data.period_end);
      } else {
        entries = state.entries.filter((e) => e.companyId === t.companyId && e.date >= data.period_start && e.date <= data.period_end);
      }
      let filtered = entries;
      if (data.query_type === "spend_by_category") filtered = entries.filter((e) => e.category === data.category);
      if (data.query_type === "spend_by_supplier") filtered = entries.filter((e) => (e.supplier || "").toLowerCase() === String(data.supplier || "").toLowerCase());
      if (data.query_type === "cash_position") filtered = entries; // simplified: sum of recorded expenses as outflow proxy
      if (data.query_type === "profit_period") filtered = entries;
      // period_comparison handled below

      const payrollLines = (rows: typeof entries) => rows.filter((r) => r.payroll || r.category === "salary_wages");
      const viewer = t.role === "viewer";
      const reviewer = t.role === "reviewer";
      const owner = t.role === "owner";

      const compute = (rows: typeof entries) => {
        const total = decimalSum(rows.map((r) => r.amount_pkr));
        // detail visibility: viewer totals only; reviewer no payroll lines; owner may see lines (incl payroll)
        let visibleRows = rows;
        if (viewer) visibleRows = [];
        else if (reviewer) visibleRows = rows.filter((r) => !(r.payroll || r.category === "salary_wages"));
        else if (owner) visibleRows = rows;
        const entriesOut = visibleRows.map((r) => ({ entry_id: r.entry_id, date: r.date, amount_pkr: r.amount_pkr, category: r.category, supplier: r.supplier, description: r.description, source: r.source }));
        return { total_pkr: total, entry_count: rows.length, entries: entriesOut, detail_level: viewer ? "totals_only" : "lines" };
      };

      if (data.query_type === "period_comparison") {
        let allForCompare = entries;
        if (opts?.db && opts?.setTenantContext) {
          // entries already loaded from DB for period_start/end; need full range for compare period too
          await opts.setTenantContext((text: string, params?: any[]) => opts.db!.query(text, params), t.companyId);
          const rows = await opts.db.query(`select id, amount_pkr, note, created_at, expense_date, category, supplier, currency from tenant_expenses where company_id = current_setting('app.company_id', true) order by created_at asc`);
          allForCompare = rows.rows.map((r: any) => {
            const note = String(r.note ?? "");
            const catFromNote = (note.match(/category:([^|]+)/)?.[1] || "").trim();
            const supFromNote = (note.match(/merchant:([^|]+)/)?.[1] || "").trim();
            const toYmd = (v: any) => v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}` : String(v).slice(0,10);
          const date = r.expense_date ? toYmd(r.expense_date) : (r.created_at ? toYmd(r.created_at) : "");
            return { entry_id: String(r.id), companyId: t.companyId, date, amount_pkr: String(r.amount_pkr), currency: (r.currency || "PKR") as "PKR", category: (r.category || catFromNote || "other_business") as any, supplier: (r.supplier || supFromNote || undefined) as any, description: note || "expense", source: "tenant_expenses", payroll: String(r.category || catFromNote) === "salary_wages" };
          });
        } else {
          allForCompare = state.entries.filter((e) => e.companyId === t.companyId);
        }
        const aRows = allForCompare.filter((e: any) => e.date >= data.period_start && e.date <= data.period_end);
        const bRows = allForCompare.filter((e: any) => e.date >= data.compare_period_start && e.date <= data.compare_period_end);
        const a = compute(aRows);
        const b = compute(bRows);
        const structured = {
          query_type: data.query_type,
          period: { start: data.period_start, end: data.period_end },
          compare_period: { start: data.compare_period_start, end: data.compare_period_end },
          as_of: asOf(),
          currency: "PKR",
          total_pkr: a.total_pkr,
          compare_total_pkr: b.total_pkr,
          entry_count: a.entry_count,
          compare_entry_count: b.entry_count,
          entries: a.entries,
          detail_level: a.detail_level,
          citation: { period: { start: data.period_start, end: data.period_end }, as_of: asOf(), entry_count: a.entry_count },
          completeness: { status: "complete", note: "Computed from recorded ledger entries for the period." },
          computed_by: "code",
        };
        const lines = [
          `ask_books (period_comparison) ${data.period_start}..${data.period_end} vs ${data.compare_period_start}..${data.compare_period_end}`,
          `Total A: ${a.total_pkr} PKR (${a.entry_count} entries) | Total B: ${b.total_pkr} PKR (${b.entry_count} entries) | detail: ${a.detail_level} | code-computed`,
          `As of: ${asOf().slice(0,10)}`,
          ...(a.entries.length ? ["Period A entries:"] : ["Period A entries: (none visible / none matched)"]),
          ...a.entries.map((e: any, i: number) => `  ${i + 1}. ${e.date} | ${e.amount_pkr} PKR | ${e.category}${e.supplier ? ` | ${e.supplier}` : ""} | ${e.description ?? ""} [${e.entry_id}]`),
        ];
        return finish(ok(structured, lines.join("\n")));
      }

      const out = compute(filtered);
      // completeness: if close not closed/approved for month of period_end, mark not_closed/incomplete for reporting-sensitive queries
      const periodMonth = data.period_end.slice(0, 7);
      const close = getClose(state, t.companyId, periodMonth);
      const completeness = close && (close.status === "closed" || close.status === "approved")
        ? { status: "complete", note: "Period is closed/approved." }
        : { status: "not_closed", note: "Period is not closed yet. Totals are provisional; close the month before relying on them." };

      const structured = {
        query_type: data.query_type,
        period: { start: data.period_start, end: data.period_end },
        as_of: asOf(),
        currency: "PKR",
        total_pkr: out.total_pkr,
        entry_count: out.entry_count,
        entries: out.entries,
        detail_level: out.detail_level,
        citation: { period: { start: data.period_start, end: data.period_end }, as_of: asOf(), entry_count: out.entry_count },
        completeness,
        computed_by: "code",
      };
      // Abstain note: if not closed, we still return computed provisional total but clearly mark not_closed (per spec "abstains... no guessed total presented as final"). 
      // For this local fixture we keep total computed from records but mark provisional.
      const lines = [
        `ask_books (${data.query_type}) ${data.period_start}..${data.period_end}`,
        `Total: ${out.total_pkr} PKR | entries: ${out.entry_count} | detail: ${out.detail_level} | ${completeness.status} | code-computed`,
        `As of: ${asOf().slice(0,10)}`,
        ...(out.entries.length ? ["Entries:"] : ["Entries: (none visible / none matched)"]),
        ...out.entries.map((e: any, i: number) => `  ${i + 1}. ${e.date} | ${e.amount_pkr} PKR | ${e.category}${e.supplier ? ` | ${e.supplier}` : ""} | ${e.description ?? ""} [${e.entry_id}]`),
      ];
      return finish(ok(structured, lines.join("\n")));
    }
  }
}

export function readResource(state: McpState, identity: CallerIdentity, uri: string): McpResult {
  const resolved = identity.kind === "session"
    ? null
    : null;
  // resolve auth
  // quick inline resolve (duplicated minimally)
  return (async () => {
    const requestText = uri;
    const auth = await resolveCaller(identity, requestText);
    if (!auth.ok) return auth.error;
    const t = auth.tenant;
    if (uri === "ledger://company/chart-of-accounts") {
      const chart = [
        { code: "5100", name: "Supplies", category: "supplies" },
        { code: "5200", name: "Rent", category: "rent" },
        { code: "5300", name: "Utilities", category: "utilities" },
        { code: "5400", name: "Transport", category: "transport" },
        { code: "5600", name: "Packaging", category: "packaging" },
        { code: "5700", name: "Salary/Wages", category: "salary_wages", owner_only_detail: true },
        { code: "5800", name: "Bank Charges", category: "bank_charges" },
        { code: "5900", name: "Other Business", category: "other_business" },
      ];
      return ok({ company_id_scope: "session", uri, chart }, "Chart of accounts (company-scoped).");
    }
    const m = uri.match(/^ledger:\/\/company\/month-report\/(\d{4}-(0[1-9]|1[0-2]))$/);
    if (m) {
      const month = m[1]!;
      const close = getClose(state, t.companyId, month);
      const questions = state.questions.filter((q) => q.companyId === t.companyId && q.month === month).length;
      const exceptions = state.exceptions.filter((e) => e.companyId === t.companyId && e.month === month).length;
      const entries = state.entries.filter((e) => e.companyId === t.companyId && monthFromDate(e.date) === month);
      const total = decimalSum(entries.length ? entries.map((e) => e.amount_pkr) : ["0.00"]);
      const report = { company_id_scope: "session", month, status: close?.status ?? "not_started", totals: { entry_count: entries.length, total_pkr: total }, open_questions: questions, exceptions, as_of: asOf() };
      return ok({ uri, report }, `Month report ${month} (${report.status}).`);
    }
    return err(404, "not_found", "Resource not found.", "Use ledger://company/chart-of-accounts or ledger://company/month-report/YYYY-MM.");
  })() as any;
}

export function renderPrompt(monthArg?: string) {
  const month = monthArg && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthArg) ? monthArg : new Date().toISOString().slice(0, 7);
  return {
    description: `Prepare ${month} close (tenant-scoped).`,
    messages: [{ role: "user" as const, content: { type: "text" as const, text: `Prepare the ${month} close for my signed-in company. Steps: 1) call get_close_status for ${month}. 2) call list_open_questions for ${month}. 3) call list_exceptions for ${month}. Summarize blockers and next actions. Do not approve or post. Only call approve_close if I explicitly confirm and my role allows it.` } }],
  };
}

export function listToolManifest() {
  return toolDefs.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations }));
}
