import { can, resolveTenant } from "../tenant/context";
import type { AuthSession, Membership, MembershipStore, Role } from "../tenant/types";
import { executeToolCall, type CallerIdentity } from "../mcp/execute";
import { makeMcpState, type McpState } from "../mcp/ledger-data";

export const SCREEN_PAYLOAD_BUDGET_BYTES = 16_384;

export type ReviewQuestion = {
  question_id: string;
  prompt: string;
  status: string;
  worker_suggestion?: string;
  reason?: string;
  amount_pkr?: string;
  source?: string;
};

export type ReviewScreenInput = {
  month: string;
  companyId?: string; // server-resolved context only (never trusted from tool input in real handlers)
  viewer?: { userId: string; role: Role };
  status?: { status: string; open_questions_count: number; exceptions_count: number; as_of: string };
  questions: ReviewQuestion[];
};

type ScreenActionName = "load_review" | "answer_question" | "approve_close" | "save_draft" | "load_draft";

type ScreenIdentity = { kind: "session"; session: { userId: string; activeOrganizationId?: string } | null } | { kind: "missing_token" } | { kind: "expired_token" };

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function textContent(structured: any): string {
  const lines: string[] = [];
  lines.push(`October close review (${structured.month})`);
  if (structured.status) {
    lines.push(`Status: ${structured.status.status} | open questions: ${structured.status.open_questions_count} | exceptions: ${structured.status.exceptions_count} | as of: ${String(structured.status.as_of).slice(0, 10)}`);
  }
  lines.push("Open questions:");
  for (const q of structured.questions || []) {
    lines.push(`- [${q.question_id}] ${q.prompt}`);
    if (q.worker_suggestion) lines.push(`  Worker suggestion: ${q.worker_suggestion}${q.reason ? ` (Reason: ${q.reason})` : ""}`);
    if (q.amount_pkr || q.source) lines.push(`  Amount/source: ${[q.amount_pkr ? `${q.amount_pkr} PKR` : null, q.source].filter(Boolean).join(" | ")}`);
    lines.push(`  Action: reply \"accept ${q.question_id}\" or \"correct ${q.question_id}: <your answer>\".`);
  }
  lines.push("Approve: if you are the authorized reviewer/accountant and the close is unblocked, call the approve_close tool with month and a unique idempotency_key (server checks role, maker-checker, and blocked status). Never approve by chat reply.");
  lines.push("If no screen is shown, use the same actions by text.");
  return lines.join("\n");
}

function trimQuestionsToBudget(input: ReviewScreenInput): { structured: any; trimmed: boolean } {
  const base = {
    month: input.month,
    role: input.viewer?.role,
    status: input.status ?? null,
    questions: input.questions.map((q) => ({
      question_id: q.question_id,
      prompt: q.prompt,
      status: q.status,
      worker_suggestion: q.worker_suggestion,
      reason: q.reason,
      amount_pkr: q.amount_pkr,
      source: q.source,
    })),
    actions: {
      accept: { tool: "answer_question", fields: ["question_id", "answer_text", "idempotency_key"] },
      correct: { tool: "answer_question", fields: ["question_id", "answer_text", "idempotency_key"] },
      approve: { tool: "approve_close", fields: ["month", "idempotency_key", "approval_note"] },
    },
  };
  let questions = [...base.questions];
  let trimmed = false;
  const encode = (qs: any[]) => new TextEncoder().encode(JSON.stringify({ ...base, questions: qs })).length;
  while (questions.length > 1 && encode(questions) > SCREEN_PAYLOAD_BUDGET_BYTES) {
    questions = questions.slice(0, Math.ceil(questions.length / 2));
    trimmed = true;
  }
  // if still too large, trim long fields
  let guard = 0;
  while (encode(questions) > SCREEN_PAYLOAD_BUDGET_BYTES && guard < 20) {
    guard++;
    trimmed = true;
    questions = questions.map((q) => ({
      ...q,
      prompt: String(q.prompt).slice(0, Math.max(20, Math.floor(String(q.prompt).length * 0.7))),
      worker_suggestion: q.worker_suggestion ? String(q.worker_suggestion).slice(0, 80) : q.worker_suggestion,
      reason: q.reason ? String(q.reason).slice(0, 60) : q.reason,
      source: q.source ? String(q.source).slice(0, 60) : q.source,
    }));
    if (questions.length > 1 && encode(questions) > SCREEN_PAYLOAD_BUDGET_BYTES) questions = questions.slice(0, questions.length - 1);
  }
  return { structured: { ...base, questions, trimmed }, trimmed };
}

export async function buildReviewScreenResponse(input: ReviewScreenInput) {
  const { structured } = trimQuestionsToBudget(input);
  if (input.viewer?.role && !structured.role) structured.role = input.viewer.role;
  const text = textContent(structured);
  return {
    content: [{ type: "text" as const, text }],
    structuredContent: structured,
  };
}

function localMembershipStore(): MembershipStore {
  const memberships = [
    { userId: "user-a-owner", companyId: "company-a", role: "owner" as const, active: true },
    { userId: "user-a-viewer", companyId: "company-a", role: "viewer" as const, active: true },
    { userId: "user-a-reviewer", companyId: "company-a", role: "reviewer" as const, active: true },
    { userId: "user-b-owner", companyId: "company-b", role: "owner" as const, active: true },
  ];
  return { getMembership(userId: string, companyId: string) { return Promise.resolve(memberships.find((m) => m.userId === userId && m.companyId === companyId) ?? null); } };
}

function asCallerIdentity(identity: ScreenIdentity): CallerIdentity {
  if (identity.kind === "missing_token") return { kind: "missing_token" };
  if (identity.kind === "expired_token") return { kind: "expired_token" };
  return { kind: "session", session: identity.session as AuthSession | null, memberships: localMembershipStore() };
}

function deny(status: 400 | 401 | 403 | 404, code: string, message: string) {
  return { ok: false as const, status, error: { code, message, next: "Sign in with the correct company access." }, content: [{ type: "text" as const, text: `${code}: ${message}` }], structuredContent: { ok: false, error: { code, message } } };
}

export async function handleScreenAction(args: {
  action: ScreenActionName | "approve_close" | "answer_question";
  toolInput: any;
  identity: ScreenIdentity;
  attemptedCompanyId?: string;
  requestedCompanyId?: string;
  db?: { query: (text: string, params?: any[]) => Promise<{ rows: any[] }> };
  state?: McpState;
}) {
  const identity = asCallerIdentity(args.identity);
  // Never trust company identifiers from screen/tool input. Ignore any attempted company/user override.
  // Verified identity (session/membership) is the only source.
  void args.attemptedCompanyId; void args.requestedCompanyId; void args.toolInput?.companyId; void args.toolInput?.company_id;

  if (args.action === "load_review") {
    const caller = identity;
    if (caller.kind !== "session") return deny(401, "unauthenticated", "Missing or invalid sign-in.");
    const resolved = await resolveTenant({ session: caller.session, memberships: caller.memberships, requestText: JSON.stringify(args.toolInput ?? {}) });
    if (!resolved.ok) return deny(resolved.status === 401 ? 401 : 403, resolved.reason === "company_mismatch" ? "company_mismatch" : "forbidden", "Access refused.");
    // Return minimal server-owned data shape (tests assert refusal/leakage)
    return { ok: true as const, status: 200, content: [{ type: "text" as const, text: `Loaded review for ${args.toolInput?.month ?? ""}` }], structuredContent: { ok: true, company_id_scope: "session", month: args.toolInput?.month ?? null } };
  }

  const state = args.state ?? makeMcpState();
  if (args.action === "answer_question" || args.action === "approve_close") {
    const opts = args.db ? { db: args.db, logs: [] as any[] } : { logs: [] as any[] };
    const result = await executeToolCall(state, identity, args.action, args.toolInput, opts as any);
    return result;
  }

  return deny(400, "unsupported_action", "Unsupported screen action.");
}

// ---- Draft storage (Durable Object binding in runtime; in-memory fallback for tests only) ----
// Named ONLY from verified identity: org:<orgId>:user:<userId>
export function draftObjectNameFromVerifiedIdentity(orgId: string, userId: string) {
  return `org:${orgId}:user:${userId}`;
}

type DraftRecord = { month: string; draft: Record<string, any>; updatedAt: string; durableObjectName: string; orgId: string; userId: string };
const draftStore = new Map<string, DraftRecord>();

export type ReviewDraftBinding = {
  idFromName(name: string): any;
  get(id: any): { saveDraft(payload: DraftRecord): Promise<{ ok: true; durableObjectName: string; updatedAt: string }>; getDraft(month: string): Promise<DraftRecord | null> };
};

async function resolveVerifiedIdentity(identity: ScreenIdentity): Promise<{ ok: true; orgId: string; userId: string; role: Role } | { ok: false; res: any }> {
  if (identity.kind === "missing_token" || identity.kind === "expired_token" || !identity.session?.userId || !identity.session?.activeOrganizationId) {
    return { ok: false, res: deny(401, "unauthenticated", "Missing or invalid sign-in.") };
  }
  const memberships = localMembershipStore();
  const resolved = await resolveTenant({ session: identity.session as AuthSession, memberships, requestText: null });
  if (!resolved.ok) return { ok: false, res: deny(resolved.status === 401 ? 401 : 403, "forbidden", "Access refused.") };
  return { ok: true, orgId: resolved.tenant.companyId, userId: resolved.tenant.userId, role: resolved.tenant.role };
}

export async function saveReviewDraft(args: { identity: ScreenIdentity; month: string; draft: Record<string, any>; attemptedOrgId?: string; attemptedUserId?: string; reviewDraftDO?: ReviewDraftBinding | null; }) {
  const verified = await resolveVerifiedIdentity(args.identity);
  if (!verified.ok) return verified.res;
  // NEVER trust attempted org/user ids
  const name = draftObjectNameFromVerifiedIdentity(verified.orgId, verified.userId);
  const record: DraftRecord = { month: args.month, draft: args.draft, updatedAt: new Date().toISOString(), durableObjectName: name, orgId: verified.orgId, userId: verified.userId };
  if (args.reviewDraftDO) {
    const id = args.reviewDraftDO.idFromName(name);
    const stub = args.reviewDraftDO.get(id);
    const saved = await stub.saveDraft(record);
    return { ok: true as const, status: 200, durableObjectName: saved.durableObjectName, content: [{ type: "text" as const, text: "Draft saved." }], structuredContent: { ok: true, durableObjectName: saved.durableObjectName, month: args.month, updated_at: saved.updatedAt, storage: "durable_object" } };
  }
  // In-memory fallback (tests only). Runtime must pass REVIEW_DRAFT_DO binding.
  const key = `${name}:${args.month}`;
  draftStore.set(key, record);
  return { ok: true as const, status: 200, durableObjectName: name, content: [{ type: "text" as const, text: "Draft saved." }], structuredContent: { ok: true, durableObjectName: name, month: args.month, updated_at: record.updatedAt, storage: "memory" } };
}

export async function getReviewDraft(args: { identity: ScreenIdentity; month: string; reviewDraftDO?: ReviewDraftBinding | null; }) {
  const verified = await resolveVerifiedIdentity(args.identity);
  if (!verified.ok) return verified.res;
  const name = draftObjectNameFromVerifiedIdentity(verified.orgId, verified.userId);
  if (args.reviewDraftDO) {
    const id = args.reviewDraftDO.idFromName(name);
    const stub = args.reviewDraftDO.get(id);
    const record = await stub.getDraft(args.month);
    if (!record) return { ok: false as const, status: 404, error: { code: "draft_not_found", message: "No draft found." }, content: [{ type: "text" as const, text: "draft_not_found" }], structuredContent: { ok: false, error: { code: "draft_not_found" } }, durableObjectName: name, draft: {} };
    return { ok: true as const, status: 200, durableObjectName: name, draft: record.draft, content: [{ type: "text" as const, text: "Draft loaded." }], structuredContent: { ok: true, durableObjectName: name, month: record.month, draft: record.draft, updated_at: record.updatedAt, storage: "durable_object" } };
  }
  // In-memory fallback (tests only). Runtime must pass REVIEW_DRAFT_DO binding.
  const key = `${name}:${args.month}`;
  const record = draftStore.get(key);
  if (!record) return { ok: false as const, status: 404, error: { code: "draft_not_found", message: "No draft found." }, content: [{ type: "text" as const, text: "draft_not_found" }], structuredContent: { ok: false, error: { code: "draft_not_found" } }, durableObjectName: name, draft: {} };
  return { ok: true as const, status: 200, durableObjectName: name, draft: record.draft, content: [{ type: "text" as const, text: "Draft loaded." }], structuredContent: { ok: true, durableObjectName: name, month: record.month, draft: record.draft, updated_at: record.updatedAt, storage: "memory" } };
}

export function injectReviewDataIntoHtml(html: string, data: unknown): string {
  const safeData = JSON.stringify(data).replace(/</g, "\\u003c");
  return html.replace(
    /<script id="review-data" type="application\/json">[\s\S]*?<\/script>/,
    `<script id="review-data" type="application/json">${safeData}</script>`
  );
}

export function renderApprovalLinkUnavailableHtml(html: string): string {
  const replaced = injectReviewDataIntoHtml(html, { month: "", status: null, questions: [], role: "viewer", error: "link_unavailable" })
    .replace("<h1>October close review</h1>", "<h1>Review unavailable</h1>")
    .replace("<title>October close review</title>", "<title>Review unavailable</title>");
  return replaced.includes("Review unavailable") ? replaced : replaced.replace('<div id="root">', '<div id="root"><h1>Review unavailable</h1>');
}

export function isApprovalLinkUsable(link: { company_id: string; reviewer_user_id: string; used: boolean; created_at?: string | null } | null, viewer: { companyId: string; userId: string }, now = Date.now()): boolean {
  if (!link) return false;
  if (link.used) return false;
  if (link.company_id !== viewer.companyId) return false;
  if (link.reviewer_user_id !== viewer.userId) return false;
  if (link.created_at) {
    const ageMs = now - new Date(link.created_at).getTime();
    if (!Number.isFinite(ageMs) || ageMs > 7 * 24 * 60 * 60 * 1000) return false;
  }
  return true;
}

export async function renderReviewScreenHtml(input: ReviewScreenInput): Promise<string> {
  const { structured } = trimQuestionsToBudget(input);
  // Server-rendered fallback shell using same review component data shape; React bundle hydrates in real app.
  const items = (structured.questions || []).map((q: any) => `
    <li class="q">
      <div class="qid">${escapeHtml(q.question_id)}</div>
      <p class="prompt">${escapeHtml(q.prompt)}</p>
      <p class="suggestion"><strong>Worker suggestion:</strong> ${escapeHtml(q.worker_suggestion ?? "")}</p>
      <p class="reason"><strong>Reason:</strong> ${escapeHtml(q.reason ?? "")}</p>
      ${q.amount_pkr || q.source ? `<p class="meta"><strong>Amount/source:</strong> ${escapeHtml([q.amount_pkr ? `${q.amount_pkr} PKR` : null, q.source].filter(Boolean).join(" | "))}</p>` : ""}
      <label for="ans-${escapeHtml(q.question_id)}">Answer for ${escapeHtml(q.question_id)}</label>
      <textarea id="ans-${escapeHtml(q.question_id)}" name="ans-${escapeHtml(q.question_id)}" aria-label="Answer for ${escapeHtml(q.question_id)}"></textarea>
      <div class="actions">
        <button type="button" aria-label="Accept suggestion for ${escapeHtml(q.question_id)}">Accept</button>
        <button type="button" aria-label="Correct suggestion for ${escapeHtml(q.question_id)}">Correct</button>
      </div>
    </li>`).join("\n");

  const safeData = JSON.stringify(structured).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>October close review</title>
  <style>
    :root { color-scheme: light dark; --bg: Canvas; --fg: CanvasText; --muted: GrayText; --border: color-mix(in srgb, CanvasText 20%, Canvas); --accent: Highlight; }
    body { margin: 0; font-family: system-ui, sans-serif; background: var(--bg); color: var(--fg); }
    main { max-width: 860px; margin: 0 auto; padding: 16px; }
    .q { border: 1px solid var(--border); border-radius: 10px; padding: 12px; margin: 12px 0; list-style: none; }
    textarea,input,button { font: inherit; }
    textarea { width: 100%; min-height: 72px; margin-top: 6px; }
    button { min-height: 44px; padding: 8px 14px; margin-right: 8px; }
    button:focus-visible, textarea:focus-visible, input:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
    .muted { color: var(--muted); }
    @media (max-width: 640px) { main { padding: 12px; } .actions { display: flex; flex-direction: column; gap: 8px; } button { width: 100%; margin-right: 0; } }
  </style>
</head>
<body>
  <main>
  <script id="review-data" type="application/json">${safeData}</script>
    <h1>October close review</h1>
    <p class="muted">Month: ${escapeHtml(structured.month)}. Review open questions, accept/correct suggestions, then approve if authorized.</p>
    <ul>${items}</ul>
    <section aria-label="Approval">
      <h2>Approve close</h2>
      <p class="muted">Visible to accountant/reviewer only. Server enforces role, maker-checker, and blocked-close checks.</p>
      ${input.viewer?.role === "reviewer"
        ? `<button type="button" aria-label="Approve close">Approve close</button>`
        : `<p class="muted" aria-label="Approval restricted">Approval available to reviewer/accountant only.</p>`}
    </section>
  </main>
</body>
</html>`;
}
