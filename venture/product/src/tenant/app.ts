import { can, resolveTenant, requireAction } from "./context";
import type { Action, ApprovalLink, AuthSession, Expense, Membership, PendingAction, PhoneLink, ResolvedTenant, TenantRecord } from "./types";

export type AppState = {
  companies: TenantRecord[];
  memberships: Membership[];
  expenses: Expense[];
  pendingActions: PendingAction[];
  approvalLinks: ApprovalLink[];
  phoneLinks: PhoneLink[];
  settings: { companyId: string; approvalThresholdPkr: number; displayName?: string; updatedBy?: string }[];
};

export function makeState(): AppState {
  return { companies: [], memberships: [], expenses: [], pendingActions: [], approvalLinks: [], phoneLinks: [], settings: [] };
}

function ok(data: unknown) { return { status: 200, body: data }; }
function err(status: 401 | 403 | 404, reason: string) {
  return { status, body: { error: status === 404 ? "not_found" : "refused", reason } };
}

const membershipStore = (state: AppState) => ({
  getMembership(userId: string, companyId: string) {
    return state.memberships.find((m) => m.userId === userId && m.companyId === companyId) ?? null;
  },
});

function pathCompany(path: string): string | null {
  const m = path.match(/\/company\/([^/]+)/);
  return m?.[1] ?? null;
}

function actionForApi(method: string, path: string): Action | null {
  if (path.startsWith("/api/v1/approvals/") && method === "POST") return "approve";
  if (path.startsWith("/api/v1/invitations") && method === "POST") return "invite";
  if (path === "/api/v1/settings" && (method === "PATCH" || method === "POST")) return "settings";
  if (path.startsWith("/api/v1/expenses") && method === "POST") return "record";
  if (method === "GET") return "read";
  if (path.startsWith("/api/v1/workflows") && method === "POST") return "workflow_start";
  return null;
}

function actionForTool(tool: string): Action | null {
  if (tool === "list_transactions" || tool === "get_records") return "read";
  if (tool === "record_expense") return "record";
  if (tool === "post_entries" || tool === "dsor_post") return "dsor_command";
  return null;
}

function requestText(input: { body?: any; path?: string }) {
  try { return JSON.stringify(input.body ?? {}); } catch { return ""; }
}

async function resolveOrRefuse(state: AppState, input: {
  session?: AuthSession | null | undefined;
  bodyCompanyId?: string | null;
  headerCompanyId?: string | null;
  pathCompanyId?: string | null;
  requestText?: string | null;
}) {
  const resolved = await resolveTenant({
    session: input.session ?? null,
    memberships: membershipStore(state),
    bodyCompanyId: input.bodyCompanyId ?? null,
    headerCompanyId: input.headerCompanyId ?? null,
    pathCompanyId: input.pathCompanyId ?? null,
    requestText: input.requestText ?? null,
  });
  if (!resolved.ok) return { error: err(resolved.status, resolved.reason) as any, tenant: null as ResolvedTenant | null };
  return { error: null as any, tenant: resolved.tenant };
}

export async function handleApi(state: AppState, input: {
  session?: AuthSession | null;
  method: string;
  path: string;
  body?: any;
  headers?: Record<string, string>;
}) {
  const { error, tenant } = await resolveOrRefuse(state, {
    session: input.session,
    bodyCompanyId: input.body?.companyId ?? null,
    headerCompanyId: input.headers?.["x-company-id"] ?? null,
    pathCompanyId: pathCompany(input.path),
    requestText: requestText({ body: input.body, path: input.path }),
  });
  if (error) return error;
  const t = tenant!;

  const action = actionForApi(input.method, input.path);
  if (!action) return err(404, "not_found");
  const denied = requireAction(t, action);
  if (denied && !denied.ok) return err(denied.status, denied.reason);

  if (input.path.startsWith("/api/v1/expenses") && input.method === "GET") {
    return ok({ companyId: t.companyId, expenses: state.expenses.filter((e) => e.companyId === t.companyId) });
  }
  if (input.path.startsWith("/api/v1/records") && input.method === "GET") {
    return ok({ companyId: t.companyId, records: state.expenses.filter((e) => e.companyId === t.companyId) });
  }
  if (input.path.startsWith("/api/v1/expenses") && input.method === "POST") {
    const amountPkr = String(input.body?.amountPkr ?? "0");
    const amtNum = Number(String(amountPkr).replace(/,/g, ""));
    const setting = state.settings.find((x)=>x.companyId===t.companyId);
    const threshold = Number(setting?.approvalThresholdPkr ?? 25000);
    if (amtNum >= threshold) {
      const action: PendingAction = { id: `act-${state.pendingActions.length + 1}`, companyId: t.companyId, kind: "approval", status: "pending", requestedBy: t.userId };
      state.pendingActions.push(action);
      return ok({ pendingApproval: true, thresholdPkr: threshold, action, amountPkr });
    }
    const exp: Expense = { id: `exp-${state.expenses.length + 1}`, companyId: t.companyId, amountPkr, note: String(input.body?.note ?? ""), createdBy: t.userId };
    state.expenses.push(exp);
    return ok({ expense: exp, thresholdPkr: threshold });
  }
  if (input.path === "/api/v1/settings" && (input.method === "PATCH" || input.method === "POST")) {
    const existing = state.settings.find((x)=>x.companyId===t.companyId);
    const displayName = input.body?.displayName !== undefined ? String(input.body.displayName) : existing?.displayName;
    const approvalThresholdPkr = input.body?.approvalThresholdPkr !== undefined ? Number(input.body.approvalThresholdPkr) : Number(existing?.approvalThresholdPkr ?? 25000);
    const next = { companyId: t.companyId, approvalThresholdPkr, ...(displayName !== undefined ? { displayName } : {}), updatedBy: t.userId };
    if (existing) Object.assign(existing, next); else state.settings.push(next as any);
    return ok({ ok: true, companyId: t.companyId, settings: next });
  }
  if (input.path.startsWith("/api/v1/approvals/") && input.method === "POST") {
    const actionId = input.path.split("/").pop()!;
    // Only actions in the resolved tenant company are visible/actionable.
    const pending = state.pendingActions.find((a) => a.id === actionId && a.companyId === t.companyId);
    if (!pending) return err(404, "not_found");
    if (pending.requestedBy === t.userId) return err(403, "self_approval_forbidden");
    pending.status = "approved";
    return ok({ approved: true, actionId, companyId: t.companyId });
  }
  if (input.path.startsWith("/api/v1/invitations") && input.method === "POST") {
    return ok({ invited: true, companyId: t.companyId });
  }
  if (input.path.startsWith("/api/v1/workflows") && input.method === "POST") {
    return ok({ started: true, companyId: t.companyId });
  }
  return err(404, "not_found");
}

export async function handleApprovalLink(state: AppState, input: {
  session?: AuthSession | null;
  linkId: string;
}) {
  const link = state.approvalLinks.find((l) => l.id === input.linkId);
  if (!link) return err(404, "not_found");

  // Requires named reviewer, signed in, right company, membership re-checked at action time.
  const { error, tenant } = await resolveOrRefuse(state, {
    session: input.session,
    // link's company is the target; do not allow session company mismatch
    bodyCompanyId: null,
    headerCompanyId: null,
    pathCompanyId: null,
    requestText: null,
  });
  if (error) return error;
  const t = tenant!;

  if (link.companyId !== t.companyId) return err(403, "company_mismatch");
  if (link.reviewerUserId !== t.userId) return err(403, "wrong_reviewer");
  if (link.used) return err(403, "link_used");

  const denied = requireAction(t, "approve");
  if (denied && !denied.ok) return err(denied.status, denied.reason);

  const action = state.pendingActions.find((a) => a.id === link.actionId && a.companyId === t.companyId);
  if (!action) return err(404, "not_found");
  if (action.requestedBy === t.userId) return err(403, "self_approval_forbidden");

  action.status = "approved";
  link.used = true;
  return ok({ approved: true, actionId: action.id, companyId: t.companyId });
}

export async function callTool(state: AppState, input: {
  session?: AuthSession | null;
  tool: string;
  args: any;
}) {
  const { error, tenant } = await resolveOrRefuse(state, {
    session: input.session,
    bodyCompanyId: input.args?.companyId ?? null,
    headerCompanyId: null,
    pathCompanyId: null,
    requestText: requestText({ body: input.args }),
  });
  if (error) return { ok: false, status: error.status, reason: error.body.reason };

  const t = tenant!;
  const action = actionForTool(input.tool);
  if (!action) return { ok: false, status: 404, reason: "unknown_tool" };
  const denied = requireAction(t, action);
  if (denied && !denied.ok) return { ok: false, status: denied.status, reason: denied.reason };

  if (input.tool === "list_transactions" || input.tool === "get_records") {
    return { ok: true, companyId: t.companyId, records: state.expenses.filter((e) => e.companyId === t.companyId) };
  }
  if (input.tool === "record_expense") {
    const exp: Expense = { id: `exp-${state.expenses.length + 1}`, companyId: t.companyId, amountPkr: String(input.args?.amountPkr ?? "0"), note: String(input.args?.note ?? ""), createdBy: t.userId };
    state.expenses.push(exp);
    return { ok: true, expense: exp };
  }
  if (input.tool === "post_entries" || input.tool === "dsor_post") {
    return { ok: true, posted: true, companyId: t.companyId, action: input.args?.action ?? "post_entries" };
  }
  return { ok: false, status: 404, reason: "unknown_tool" };
}

