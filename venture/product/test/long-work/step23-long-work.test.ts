import { describe, expect, it } from "vitest";
import { createMcpTestHarness } from "../../src/mcp/test-harness";
import { createCloseTask, getCloseTask, stopCloseTaskForAuthority } from "../../src/mcp/close-tasks";
import { createCloseEventSubscriber } from "../../src/mcp/close-events";
import { sealApprovalRequestState, verifyApprovalRequestState } from "../../src/mcp/close-confirmation";
import { executeToolCall } from "../../src/mcp/execute";
import { makeMcpState } from "../../src/mcp/ledger-data";
import { formatCallerToken, verifyCallerToken } from "../../src/step19/caller-token";
import { isNonRetryableWorkflowError } from "../../src/step19/workflow-errors";
import { NativeNeonDsorAdapter } from "../../src/dsor/native-neon-adapter";

// Step 23 (tests first). Real entry points named per case.
// Feature stubs (close-tasks/close-events/close-confirmation) throw "not implemented" so cases run and fail.

describe("Step 23 long work in the chat (real entry points)", () => {
  it("start_close (MCP tool) returns a task handle at once and records tenant envelope for Workflow start", async () => {
    const h = await createMcpTestHarness();

    const res: any = await h.callTool("user-a-owner", "start_close", {
      month: "2026-10",
      idempotency_key: "idem-start-close-1",
    });

    // start_close must be a real tool (not unknown_tool) returning a task handle.
    expect(res.ok).toBe(true);
    expect(res.structuredContent.task_id).toBeTruthy();
    expect(res.structuredContent.status).toBe("working");
    expect(res.structuredContent.company_id_scope).toBe("session");

    // Task status store must know the same task (Workflow run ID / handle) for this company.
    const task = getCloseTask({ companyId: "company-a", taskId: res.structuredContent.task_id });
    expect(task?.task_id).toBe(res.structuredContent.task_id);
    expect(task?.status).toBe("working");
  });

  it("get_job_status (MCP tool) and getCloseTask(task status) report same status for the right company only", async () => {
    const h = await createMcpTestHarness();

    // Seed a task handle for company-a (feature entry point).
    const seeded = createCloseTask({ companyId: "company-a", userId: "user-a-owner", month: "2026-10", requestId: "req-a-1" });
    expect(seeded.task_id).toBeTruthy();

    const byTool: any = await h.callTool("user-a-owner", "get_job_status", { task_id: seeded.task_id });
    const byStore = getCloseTask({ companyId: "company-a", taskId: seeded.task_id });

    expect(byTool.ok).toBe(true);
    expect(byTool.structuredContent.task_id).toBe(seeded.task_id);
    expect(byTool.structuredContent.status).toBe(byStore?.status);
    expect(byTool.structuredContent.company_id_scope).toBe("session");

    // Cross-company read must not leak company-a task.
    const other: any = await h.callTool("user-b-owner", "get_job_status", { task_id: seeded.task_id });
    expect(other.ok).toBe(false);
    expect([401, 403, 404]).toContain(other.status);
    expect(JSON.stringify(other)).not.toContain("company-a");
    const otherStore = getCloseTask({ companyId: "company-b", taskId: seeded.task_id });
    expect(otherStore).toBeNull();
  });

  it("close-events subscriber delivers only to same company and carries no record contents", async () => {
    const bus = createCloseEventSubscriber();
    bus.subscribe("user-a-owner", "company-a");
    bus.subscribe("user-b-owner", "company-b");

    bus.publish({
      name: "close.waiting_for_you",
      companyId: "company-a",
      closeId: "close-2026-10",
      month: "2026-10",
      openQuestionsCount: 2,
      // sensitive fields that must never be delivered
      questionText: "Confirm flour purchase Rs 2250",
      amount_pkr: "2250.00",
      note: "bank line details",
    } as any);

    const aEvents = bus.delivered("user-a-owner");
    const bEvents = bus.delivered("user-b-owner");
    expect(aEvents).toHaveLength(1);
    expect(aEvents[0]).toMatchObject({ name: "close.waiting_for_you", companyId: "company-a", closeId: "close-2026-10" });
    expect(bEvents).toHaveLength(0);

    const payload = JSON.stringify(aEvents[0]);
    expect(payload).not.toContain("Confirm flour purchase");
    expect(payload).not.toContain("2250.00");
    expect(payload).not.toContain("bank line details");
    expect(payload).not.toContain("questionText");
  });

  it("approve_close (MCP tool) asks for confirmation and does nothing until it gets one", async () => {
    const h = await createMcpTestHarness();
    // Make 2026-10 confirmable: ready_for_review, submitted by owner (so reviewer can approve), no blockers.
    const close = h.state.closes.find((c: any) => c.companyId === "company-a" && c.month === "2026-10")!;
    close.status = "ready_for_review";
    close.submitted_by = "user-a-owner";
    h.state.questions = h.state.questions.filter((q: any) => !(q.companyId === "company-a" && q.month === "2026-10"));
    h.state.exceptions = h.state.exceptions.filter((e: any) => !(e.companyId === "company-a" && e.month === "2026-10"));
    const before: any = await h.snapshot("company-a");

    const res: any = await h.callTool("user-a-reviewer", "approve_close", {
      month: "2026-10",
      idempotency_key: "idem-approve-confirm-1",
    });

    expect(res.ok).toBe(false);
    expect(res.status).toBe(409);
    expect(res.error.code).toBe("confirmation_required");
    expect(res.structuredContent.confirmation_required).toBe(true);
    expect(String(res.structuredContent.confirmation_prompt)).toMatch(/Approve .*2026-10/);
    expect(String(res.structuredContent.confirmation_prompt)).toMatch(/locks the month/i);
    expect(res.structuredContent.request_state).toBeTruthy();
    // Live bug: model must see code+state in tool result text (not only structuredContent).
    const text = (res.content || []).map((c: any) => c.text || "").join("\n");
    expect(text).toContain(res.structuredContent.confirmation_code);
    expect(text).toContain(res.structuredContent.request_state);
    expect(text).toMatch(/call approve_close again/i);
    expect(text).toContain("Demo Traders"); // actual company name, not company id

    const after: any = await h.snapshot("company-a");
    expect(after.approvedCloseMonths).toEqual(before.approvedCloseMonths);
  });

  it("sealed requestState (verifyApprovalRequestState) refuses replay by other person/company, changed args, or expiry", async () => {
    const args = { month: "2026-10", idempotency_key: "idem-approve-2" };
    const requestState = sealApprovalRequestState({
      companyId: "company-a",
      userId: "user-a-reviewer",
      tool: "approve_close",
      args,
      expiresAt: "2026-12-31T01:00:00Z",
    });

    const ok = verifyApprovalRequestState({
      requestState,
      companyId: "company-a",
      userId: "user-a-reviewer",
      tool: "approve_close",
      args,
      nowIso: "2026-12-31T00:30:00Z",
    });
    expect(ok).toEqual({ ok: true });

    const otherPerson = verifyApprovalRequestState({ requestState, companyId: "company-a", userId: "user-a-owner", tool: "approve_close", args, nowIso: "2026-12-31T00:30:00Z" });
    expect(otherPerson.ok).toBe(false);

    const otherCompany = verifyApprovalRequestState({ requestState, companyId: "company-b", userId: "user-a-reviewer", tool: "approve_close", args, nowIso: "2026-12-31T00:30:00Z" });
    expect(otherCompany.ok).toBe(false);

    const changedArgs = verifyApprovalRequestState({ requestState, companyId: "company-a", userId: "user-a-reviewer", tool: "approve_close", args: { month: "2026-11", idempotency_key: "idem-approve-2" }, nowIso: "2026-12-31T00:30:00Z" });
    expect(changedArgs.ok).toBe(false);

    const expired = verifyApprovalRequestState({ requestState, companyId: "company-a", userId: "user-a-reviewer", tool: "approve_close", args, nowIso: "2026-12-31T01:00:01Z" });
    expect(expired.ok).toBe(false);
  });

  it("approve_close (MCP tool) two-call fallback confirms with confirmation_code + request_state when no elicitation", async () => {
    const h = await createMcpTestHarness();
    // Make 2026-11 confirmable by a different reviewer than submitter.
    const close = h.state.closes.find((c: any) => c.companyId === "company-a" && c.month === "2026-11")!;
    close.status = "ready_for_review";
    close.submitted_by = "user-a-owner"; // reviewer is not submitter

    const first: any = await h.callTool("user-a-reviewer", "approve_close", {
      month: "2026-11",
      idempotency_key: "idem-approve-fallback-1",
    });
    expect(first.ok).toBe(false);
    expect(first.error.code).toBe("confirmation_required");
    expect(first.structuredContent.confirmation_code).toBeTruthy();
    expect(first.structuredContent.request_state).toBeTruthy();

    const second: any = await h.callTool("user-a-reviewer", "approve_close", {
      month: "2026-11",
      idempotency_key: "idem-approve-fallback-1",
      confirmation_code: first.structuredContent.confirmation_code,
      request_state: first.structuredContent.request_state,
    });
    expect(second.ok).toBe(true);
    expect(["approved", "already_approved"]).toContain(second.structuredContent.status);
  });

  it("demoted reviewer mid-run stops close task before approval step (getCloseTask/stopCloseTaskForAuthority)", async () => {
    const h = await createMcpTestHarness();
    const seeded = createCloseTask({ companyId: "company-a", userId: "user-a-owner", month: "2026-10", requestId: "req-midrun-1" });
    expect(seeded.task_id).toBeTruthy();

    // Demote reviewer (consequential step would be approval). Workflow must stop before approval.
    await h.removeMember("user-a-reviewer"); // demote/remove before consequential step
    const stopped = stopCloseTaskForAuthority({
      companyId: "company-a",
      taskId: seeded.task_id,
      reason: "Reviewer removed/demoted before approval step; approval not authorized.",
    });
    expect(stopped.stopped).toBe(true);

    const task = getCloseTask({ companyId: "company-a", taskId: seeded.task_id });
    expect(["blocked", "failed", "cancelled"]).toContain(task?.status);
    expect(String(task?.reason).toLowerCase()).toMatch(/removed|demoted|not authorized|role/);

    const snap: any = await h.snapshot("company-a");
    expect(snap.approvedCloseMonths).not.toContain("2026-10");
  });

  it("native adapter ensures legacy companies row for tenant-only company before decision insert (no legacy companies row required)", async () => {
    const calls: string[] = [];
    const sql: any = Object.assign((..._a: any[]) => [], { transaction: async (fn: any) => {
      const tx: any = (strings: TemplateStringsArray, ...vals: any[]) => { calls.push(strings.join("?")); return { strings, vals }; };
      const result = fn(tx);
      return Array.isArray(result) ? result : [result];
    }});
    const adapter = new NativeNeonDsorAdapter(sql);
    await adapter.recordDecision({ id:"d1", at:"2027-01-01T00:00:00Z", companyId:"company_demo_traders", actorUserId:"u1", action:"post", outcome:"allowed", reason:"ok", ruleRefs:[], evidence:{} } as any);
    const companyIdx = calls.findIndex(s => s.toLowerCase().includes("insert into companies"));
    const decisionIdx = calls.findIndex(s => s.toLowerCase().includes("insert into decisions"));
    expect(companyIdx).toBeGreaterThan(-1);
    expect(decisionIdx).toBeGreaterThan(companyIdx);
    // scoped to same company id only
    const companyCall = (calls[companyIdx] || "").toLowerCase();
    expect(companyCall).toContain("on conflict");
  });

  it("classifies permanent DB/constraint workflow errors as non-retryable (FK seed errors must not retry forever)", () => {
    expect(isNonRetryableWorkflowError(new Error('insert or update on table "decisions" violates foreign key constraint "decisions_company_id_fkey"'))).toBe(true);
    expect(isNonRetryableWorkflowError(new Error("temporary network timeout"))).toBe(false);
  });

  it("start_close (DB path) creates tenant_closes row in_progress for the right company and does not reset an approved month", async () => {
    const state = makeMcpState();
    const identity = { kind: "session" as const, session: { userId: "user-a-owner", activeOrganizationId: "company-a" }, memberships: { getMembership: async (userId: string, companyId: string) => userId === "user-a-owner" && companyId === "company-a" ? { userId, companyId, role: "owner" as const, active: true } : null } };
    const calls: Array<{ text: string; params: any[] }> = [];
    let tenantSetTo: string | null = null;
    let closeRow: any = null; // no existing row
    const fakeDb = {
      async query(text: string, params: any[] = []) {
        calls.push({ text, params });
        const t = text.toLowerCase();
        if (t.includes("set_config('app.company_id'")) { tenantSetTo = params[0]; return { rows: [] }; }
        if (t.includes("from tenant_closes") && t.includes("select")) {
          // must be tenant-scoped
          if (!t.includes("current_setting('app.company_id'")) throw new Error("missing_tenant_scope");
          return { rows: closeRow ? [closeRow] : [] };
        }
        if (t.includes("insert into tenant_closes")) {
          if (!t.includes("current_setting('app.company_id'")) throw new Error("missing_tenant_scope_insert");
          if (!tenantSetTo) throw new Error("tenant_not_set");
          // simulate insert / on conflict
          if (!closeRow) {
            closeRow = { company_id: tenantSetTo, month: params[0] ?? params[1], status: "in_progress", submitted_by: params[1] ?? params[2] };
          }
          return { rows: [] };
        }
        return { rows: [] };
      },
    };

    const res: any = await executeToolCall(state, identity as any, "start_close", { month: "2026-12", idempotency_key: "idem-start-db-1" }, {
      db: fakeDb,
      setTenantContext: async (sql: any, companyId: string) => { await sql("select set_config('app.company_id', $1, false)", [companyId]); },
    });
    expect(res.ok).toBe(true);
    expect(tenantSetTo).toBe("company-a");
    const insert = calls.find((c) => c.text.toLowerCase().includes("insert into tenant_closes"));
    expect(insert).toBeTruthy();
    // row created in_progress
    expect(closeRow.status).toBe("in_progress");
    expect(closeRow.company_id).toBe("company-a");
    expect(closeRow.month).toBe("2026-12");

    // Second call must not duplicate/reset an approved month.
    closeRow = { company_id: "company-a", month: "2026-12", status: "approved", submitted_by: "user-a-owner", approved_by: "user-a-reviewer" };
    const res2: any = await executeToolCall(state, identity as any, "start_close", { month: "2026-12", idempotency_key: "idem-start-db-2" }, {
      db: fakeDb,
      setTenantContext: async (sql: any, companyId: string) => { await sql("select set_config('app.company_id', $1, false)", [companyId]); },
    });
    expect(res2.ok).toBe(true);
    expect(closeRow.status).toBe("approved"); // not reset
  });

  it("start_close creates a real Workflow instance when workflow binding is provided (runtime path)", async () => {
    const state = makeMcpState();
    const identity = { kind: "session" as const, session: { userId: "user-a-owner", activeOrganizationId: "company-a" }, memberships: { getMembership: async (userId: string, companyId: string) => userId === "user-a-owner" && companyId === "company-a" ? { userId, companyId, role: "owner" as const, active: true } : null } };
    const calls: any[] = [];
    const workflow = { create: async (args: any) => { calls.push(args); return { id: args.id }; } };
    const res: any = await executeToolCall(state, identity as any, "start_close", { month: "2026-10", idempotency_key: "idem-wf-1" }, { workflow });
    expect(res.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].id).toBe("company_company-a_close_2026-10");
    expect(calls[0].params.companyId).toBe("company-a");
    expect(calls[0].params.month).toBe("2026-10");
    expect(calls[0].params.actorUserId).toBe("user-a-owner");
    // Token format must be accepted by the real door verifier (one format, one place).
    const verified = verifyCallerToken(calls[0].params.callerToken);
    expect(verified?.companyId).toBe("company-a");
    expect(verified?.userId).toBe("user-a-owner");
    expect(verified?.role).toBe("owner");
  });

  it("get_job_status maps a running/waiting workflow to input_required with next step (not plain working)", async () => {
    const state = makeMcpState();
    const identity = { kind: "session" as const, session: { userId: "user-a-owner", activeOrganizationId: "company-a" }, memberships: { getMembership: async (userId: string, companyId: string) => userId === "user-a-owner" && companyId === "company-a" ? { userId, companyId, role: "owner" as const, active: true } : null } };
    const workflow = { get: async (_id: string) => ({ status: async () => ({ status: "running" }) }) };
    const fakeDb = {
      async query(text: string) {
        if (text.includes("from tenant_closes")) return { rows: [{ month: "2027-01", status: "in_progress" }] };
        return { rows: [] };
      },
    };
    const res: any = await executeToolCall(state, identity as any, "get_job_status", { task_id: "company:company-a:close:2027-01" }, {
      db: fakeDb, setTenantContext: async () => {}, workflow,
    });
    expect(res.ok).toBe(true);
    expect(res.structuredContent.status).toBe("input_required");
    expect(String(res.structuredContent.next_step || res.content?.[0]?.text || "").toLowerCase()).toMatch(/wait|review|approval|next step/);
  });

  it("get_job_status surfaces workflow errored status (does not mask as DB input_required)", async () => {
    const state = makeMcpState();
    const identity = { kind: "session" as const, session: { userId: "user-a-owner", activeOrganizationId: "company-a" }, memberships: { getMembership: async (userId: string, companyId: string) => userId === "user-a-owner" && companyId === "company-a" ? { userId, companyId, role: "owner" as const, active: true } : null } };
    const workflow = {
      get: async (_id: string) => ({
        status: async () => ({ status: "errored", error: { message: "unauthorized_caller", name: "Error" } }),
      }),
    };
    const fakeDb = {
      async query(text: string) {
        if (text.includes("from tenant_closes")) return { rows: [{ month: "2026-10", status: "ready_for_review" }] };
        return { rows: [] };
      },
    };
    const res: any = await executeToolCall(state, identity as any, "get_job_status", { task_id: "company:company-a:close:2026-10" }, {
      db: fakeDb,
      setTenantContext: async () => {},
      workflow,
    });
    expect(res.ok).toBe(true);
    expect(res.structuredContent.status).toBe("failed");
    expect(String(res.structuredContent.reason)).toContain("unauthorized_caller");
  });

  it("get_job_status derives from DB close row (restart-safe; no task memory)", async () => {
    // Simulates restart: no in-memory task map is consulted; status comes from DB row.
    const state = makeMcpState();
    const identity = { kind: "session" as const, session: { userId: "user-a-owner", activeOrganizationId: "company-a" }, memberships: { getMembership: async (userId: string, companyId: string) => userId === "user-a-owner" && companyId === "company-a" ? { userId, companyId, role: "owner" as const, active: true } : null } };
    const fakeDb = {
      async query(text: string, params: any[] = []) {
        if (text.includes("from tenant_closes")) {
          return { rows: [{ month: "2026-10", status: "ready_for_review" }] };
        }
        return { rows: [] };
      },
    };
    const res: any = await executeToolCall(state, identity as any, "get_job_status", { task_id: "company:company-a:close:2026-10" }, {
      db: fakeDb,
      setTenantContext: async () => {},
    });
    expect(res.ok).toBe(true);
    expect(res.structuredContent.task_id).toBe("company:company-a:close:2026-10");
    expect(res.structuredContent.status).toBe("input_required"); // derived from DB status, not memory
    expect(res.structuredContent.company_id_scope).toBe("session");
  });
});
