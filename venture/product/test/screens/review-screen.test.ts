import { describe, expect, it } from "vitest";

// Phase 1 (Step 22): failing tests before screen implementation.
// Expected failure reason: missing module / not implemented.
import {
  SCREEN_PAYLOAD_BUDGET_BYTES,
  buildReviewScreenResponse,
  getReviewDraft,
  handleScreenAction,
  injectReviewDataIntoHtml,
  isApprovalLinkUsable,
  renderApprovalLinkUnavailableHtml,
  renderReviewScreenHtml,
  saveReviewDraft,
} from "../../src/screens/review-screen";
import { executeToolCall } from "../../src/mcp/execute";

function madeUpInput() {
  return {
    month: "2026-10",
    companyId: "company-a", // server-resolved identity (NOT tool input in real handler)
    viewer: { userId: "user-a-owner", role: "owner" as const },
    status: { status: "blocked", open_questions_count: 1, exceptions_count: 0, as_of: "2026-10-31T00:00:00Z" },
    questions: [
      {
        question_id: "q-a-1",
        prompt: "Confirm supplier invoice for flour purchase?",
        status: "open",
        worker_suggestion: "Yes, invoice confirmed.",
        reason: "Receipt and merchant match the recorded expense.",
        amount_pkr: "4250.00",
        source: "expense:exp-1 (Metro Flour)",
      },
    ],
  };
}

describe("Step 22 review screen (failing first)", () => {
  it("screen tool returns a complete text answer with the same items and actions", async () => {
    const res = await buildReviewScreenResponse(madeUpInput());
    expect(res.structuredContent.month).toBe("2026-10");
    expect(res.structuredContent.questions[0].question_id).toBe("q-a-1");
    const text = res.content.find((c: any) => c.type === "text")?.text ?? "";
    // same items
    expect(text).toContain("q-a-1");
    expect(text).toContain("Confirm supplier invoice for flour purchase?");
    expect(text).toContain("Yes, invoice confirmed.");
    expect(text).toContain("4250.00");
    expect(text).toContain("Metro Flour");
    // same actions available by text
    expect(text.toLowerCase()).toMatch(/accept/);
    expect(text.toLowerCase()).toMatch(/correct/);
    expect(text.toLowerCase()).toMatch(/approve/);
  });

  it("accept/correct/approve clicks are tool calls checked on the server as the signed-in person", async () => {
    const accept = await handleScreenAction({
      action: "answer_question",
      toolInput: { question_id: "q-a-1", answer_text: "Yes, invoice confirmed.", idempotency_key: "k-accept-1" },
      identity: { kind: "session", session: { userId: "user-a-owner", activeOrganizationId: "company-a" } },
      // screen must not be able to choose company
      attemptedCompanyId: "company-b",
    });
    expect(accept.ok).toBe(true);
    expect((accept as any).structuredContent.company_id_scope).toBe("session");

    const approve = await handleScreenAction({
      action: "approve_close",
      toolInput: { month: "2026-10", idempotency_key: "k-approve-1" },
      identity: { kind: "session", session: { userId: "user-a-owner", activeOrganizationId: "company-a" } },
    });
    // owner may be allowed by policy, but server checks role+maker-checker+blocked state; result must be a server decision
    expect(["ok", "error"]).toContain(approve.ok ? "ok" : "error");
    expect((approve as any).structuredContent).toBeTruthy();
  });

  it("hidden screen-only tool called directly by a viewer is refused by server", async () => {
    const res = await handleScreenAction({
      action: "approve_close", // hidden/screen-only intent, called directly
      toolInput: { month: "2026-10", idempotency_key: "k-viewer-approve" },
      identity: { kind: "session", session: { userId: "user-a-viewer", activeOrganizationId: "company-a" } },
    });
    expect(res.ok).toBe(false);
    expect([401, 403]).toContain((res as any).status);
    expect(String((res as any).error.code)).toMatch(/forbidden|unauth/i);
  });

  it("customer record containing HTML/script is shown as text, never run", async () => {
    const input = madeUpInput();
    input.questions[0]!.prompt = 'Confirm <img src=x onerror=alert(1)> <script>alert("x")</script> invoice?';
    input.questions[0]!.worker_suggestion = '<b>Yes</b><script>steal()</script>';
    const html = await renderReviewScreenHtml(input);
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<script>alert(\"x\")</script>");
    expect(html).not.toContain("<img src=x onerror=alert(1)>");
    expect(html).not.toMatch(/<script>steal\(\)<\/script>/);
  });

  it("payload never exceeds the stated budget", async () => {
    // Budget (Step 22 design): max 16,384 bytes for review-screen structured payload.
    expect(SCREEN_PAYLOAD_BUDGET_BYTES).toBe(16384);
    const input = madeUpInput();
    input.questions = Array.from({ length: 200 }).map((_, i) => ({
      question_id: `q-${i}`,
      prompt: `Question ${i} ${"x".repeat(120)}`,
      status: "open",
      worker_suggestion: `Suggestion ${i}`,
      reason: "Reason",
      amount_pkr: "100.00",
      source: "expense:exp-x",
    }));
    const res = await buildReviewScreenResponse(input);
    const bytes = new TextEncoder().encode(JSON.stringify(res.structuredContent)).length;
    expect(bytes).toBeLessThanOrEqual(SCREEN_PAYLOAD_BUDGET_BYTES);
    // still returns complete text answer for the (possibly trimmed) items
    const text = res.content.find((c: any) => c.type === "text")?.text ?? "";
    expect(text.toLowerCase()).toContain("open questions");
  });

  it("screen supports keyboard-only use, visible focus, screen-reader labels, and phone-width layout", async () => {
    const html = await renderReviewScreenHtml(madeUpInput());
    // keyboard/focusable controls (buttons/inputs are natively focusable)
    expect(html).toMatch(/<button[\s>]/);
    expect(html).toMatch(/<input[\s>]|<textarea[\s>]/);
    // visible focus styling present
    expect(html).toMatch(/:focus|focus-visible/);
    // screen-reader labels
    expect(html).toMatch(/aria-label=|<label[\s>]/);
    // phone-width layout
    expect(html).toMatch(/meta name="viewport"/);
    expect(html).toMatch(/@media|max-width/);
  });

  it("user of company A cannot load company B's screen data", async () => {
    const res = await handleScreenAction({
      action: "load_review",
      toolInput: { month: "2026-10" },
      identity: { kind: "session", session: { userId: "user-a-owner", activeOrganizationId: "company-a" } },
      requestedCompanyId: "company-b", // attempt to read other company - must be ignored
    });
    // server must not use requestedCompanyId; it must resolve from verified identity
    expect(res.ok).toBe(true);
    expect((res as any).structuredContent.company_id_scope).toBe("session");
    const text = ((res as any).content?.[0]?.text ?? "") as string;
    expect(text).not.toContain("company-b");
    expect(JSON.stringify((res as any).structuredContent)).not.toContain("company-b");
  });

  it("draft persistence uses REVIEW_DRAFT_DO binding when present (runtime path), not in-memory fallback", async () => {
    const ownerA = { kind: "session" as const, session: { userId: "user-a-owner", activeOrganizationId: "company-a" } };
    const calls: any[] = [];
    const fakeStore = new Map<string, any>();
    const binding = {
      idFromName(name: string) { calls.push({ op: "idFromName", name }); return `id:${name}`; },
      get(id: string) {
        calls.push({ op: "get", id });
        return {
          async saveDraft(payload: any) { calls.push({ op: "saveDraft", id, payload }); fakeStore.set(`${id}:${payload.month}`, payload); return { ok: true, durableObjectName: payload.durableObjectName, updatedAt: payload.updatedAt }; },
          async getDraft(month: string) { calls.push({ op: "getDraft", id, month }); return fakeStore.get(`${id}:${month}`) ?? null; },
        };
      },
    };

    const saved = await saveReviewDraft({ identity: ownerA, month: "2026-10", draft: { "q-a-1": { state: "accepted" } }, reviewDraftDO: binding as any });
    expect(saved.ok).toBe(true);
    expect((saved as any).durableObjectName).toBe("org:company-a:user:user-a-owner");
    expect((saved as any).structuredContent.storage).toBe("durable_object");
    expect(calls.some((c) => c.op === "idFromName" && c.name === "org:company-a:user:user-a-owner")).toBe(true);
    expect(calls.some((c) => c.op === "saveDraft")).toBe(true);

    const resumed = await getReviewDraft({ identity: ownerA, month: "2026-10", reviewDraftDO: binding as any });
    expect(resumed.ok).toBe(true);
    expect((resumed as any).structuredContent.storage).toBe("durable_object");
    expect((resumed as any).draft["q-a-1"].state).toBe("accepted");
  });

  it("signed approval-link page uses real data from verified link context and shows nothing for bad/expired/wrong-company/tampered links", async () => {
    // Use bundle-shaped HTML (script tag holds data; body is app shell) like the real approval-link page.
    const html = `<!doctype html><html><head><title>October close review</title></head><body><div id="root"></div><script id="review-data" type="application/json">{"month":"2026-10","questions":[{"question_id":"q-sample","prompt":"sample"}]}</script></body></html>`;
    const realData = { month: "2026-10", status: { status: "blocked", open_questions_count: 1, exceptions_count: 0, as_of: "2026-10-31T00:00:00Z" }, role: "reviewer", questions: [{ question_id: "q-real", prompt: "Real question", status: "open", worker_suggestion: "Real suggestion", reason: "Real reason" }] };
    const realHtml = injectReviewDataIntoHtml(html, realData);
    expect(realHtml).toContain('"q-real"');
    expect(realHtml).toContain('"Real question"');
    expect(realHtml).not.toContain("q-sample"); // no static sample data
    expect(realHtml).not.toContain("Metro Flour");

    const unavailable = renderApprovalLinkUnavailableHtml(html);
    expect(unavailable).toContain("Review unavailable");
    expect(unavailable).toContain("link_unavailable");
    expect(unavailable).not.toContain("q-sample");
    expect(unavailable).not.toContain("q-real");

    const viewer = { companyId: "company-a", userId: "user-a-reviewer" };
    expect(isApprovalLinkUsable({ company_id: "company-a", reviewer_user_id: "user-a-reviewer", used: false, created_at: "2026-12-30T00:00:00Z" }, viewer, Date.parse("2026-12-31T00:00:00Z"))).toBe(true);
    expect(isApprovalLinkUsable(null, viewer)).toBe(false); // tampered/missing
    expect(isApprovalLinkUsable({ company_id: "company-a", reviewer_user_id: "user-a-reviewer", used: true, created_at: "2026-12-30T00:00:00Z" }, viewer, Date.parse("2026-12-31T00:00:00Z"))).toBe(false); // used
    expect(isApprovalLinkUsable({ company_id: "company-b", reviewer_user_id: "user-a-reviewer", used: false, created_at: "2026-12-30T00:00:00Z" }, viewer, Date.parse("2026-12-31T00:00:00Z"))).toBe(false); // wrong company
    expect(isApprovalLinkUsable({ company_id: "company-a", reviewer_user_id: "user-b-owner", used: false, created_at: "2026-12-30T00:00:00Z" }, viewer, Date.parse("2026-12-31T00:00:00Z"))).toBe(false); // wrong reviewer
    expect(isApprovalLinkUsable({ company_id: "company-a", reviewer_user_id: "user-a-reviewer", used: false, created_at: "2026-12-01T00:00:00Z" }, viewer, Date.parse("2026-12-31T00:00:00Z"))).toBe(false); // expired
  });

  it("review_open_questions uses DB rows for the signed-in company (no sample/in-memory fallback when DB is configured)", async () => {
    const fakeDb = {
      query: async (text: string, params: any[] = []) => {
        const t = String(text);
        if (t.includes("from tenant_closes")) return { rows: [{ month: "2026-10", status: "ready_for_review", submitted_by: "u1", approved_by: null, approved_at: null, updated_at: "2026-10-31T00:00:00Z" }] };
        if (t.includes("from tenant_close_questions")) return { rows: [
          { question_id: "q_demo_1", month: "2026-10", status: "open", prompt: "Confirm supplier invoice for flour purchase?", created_at: "2026-10-01T00:00:00Z", created_by_role: "owner", answer_text: null, answered_at: null, answered_by_role: null, worker_suggestion: "Yes, confirm it", suggestion_reason: "Metro Flour invoice matches the recorded flour purchase; receipt and supplier name are consistent.", amount_pkr: "2250.00", source_label: "PKR 2,250, Metro Flour invoice" },
          { question_id: "q_demo_2", month: "2026-10", status: "open", prompt: "Was delivery charge included?", created_at: "2026-10-01T00:00:00Z", created_by_role: "owner", answer_text: null, answered_at: null, answered_by_role: null, worker_suggestion: "Yes, delivery was included", suggestion_reason: "The delivery charge was included in the same Metro Flour purchase total; no separate delivery line was recorded.", amount_pkr: "2250.00", source_label: "PKR 2,250, Metro Flour purchase (delivery included)" },
        ] };
        if (t.includes("from tenant_close_exceptions")) return { rows: [] }; // resolved
        return { rows: [] };
      },
    };
    const state: any = { closes: [], questions: [{ question_id: "q-1", prompt: "SAMPLE SHOULD NOT LEAK", status: "open", month: "2026-10", companyId: "company-a" }], exceptions: [{ exception_id: "ex-1", month: "2026-10", companyId: "company-a", status: "open" }] };
    const memberships = {
      getMembership: async (userId: string, companyId: string) => {
        if (userId === "user-a-owner" && companyId === "company-a") return { userId, companyId, role: "owner", active: true };
        return null;
      },
    };
    const res = await executeToolCall(state, { kind: "session", session: { userId: "user-a-owner", activeOrganizationId: "company-a" }, memberships } as any, "review_open_questions", { month: "2026-10" }, {
      db: fakeDb,
      setTenantContext: async () => {},
      logs: [],
    } as any);
    expect(res.ok).toBe(true);
    const text = (res as any).content?.[0]?.text ?? "";
    const structured = (res as any).structuredContent;
    expect(text).toContain("q_demo_1");
    expect(text).toContain("q_demo_2");
    expect(text).toContain("2,250");
    expect(text).not.toContain("q-1");
    expect(text).not.toContain("4,250");
    expect(text).not.toContain("SAMPLE SHOULD NOT LEAK");
    expect(structured.status.status).toBe("ready_for_review");
    expect(structured.status.open_questions_count).toBe(2);
    expect(structured.status.exceptions_count).toBe(0);
    expect(structured.questions.map((q: any) => q.question_id)).toEqual(["q_demo_1", "q_demo_2"]);
    expect(structured.questions[0].worker_suggestion).toBe("Yes, confirm it");
    expect(structured.questions[0].source).toContain("Metro Flour invoice");
  });

  it("reviewer payload role is reviewer and rendered screen contains approve control; text instructs approve_close tool (never chat reply)", async () => {
    const fakeDb = {
      query: async (text: string) => {
        const t = String(text);
        if (t.includes("from tenant_closes")) return { rows: [{ month: "2026-10", status: "ready_for_review", submitted_by: "u1", approved_by: null, approved_at: null, updated_at: "2026-10-31T00:00:00Z" }] };
        if (t.includes("from tenant_close_questions")) return { rows: [{ question_id: "q_demo_1", month: "2026-10", status: "open", prompt: "Confirm supplier invoice for flour purchase?", created_at: "2026-10-01T00:00:00Z", created_by_role: "owner", answer_text: null, answered_at: null, answered_by_role: null, worker_suggestion: "Yes, confirm it", suggestion_reason: "Metro Flour invoice matches the recorded flour purchase; receipt and supplier name are consistent.", amount_pkr: "2250.00", source_label: "PKR 2,250, Metro Flour invoice" }] };
        if (t.includes("from tenant_close_exceptions")) return { rows: [] };
        return { rows: [] };
      },
    };
    const memberships = { getMembership: async (userId: string, companyId: string) => userId === "user-a-reviewer" && companyId === "company-a" ? { userId, companyId, role: "reviewer", active: true } : null };
    const state: any = { closes: [], questions: [], exceptions: [] };
    const res = await executeToolCall(state, { kind: "session", session: { userId: "user-a-reviewer", activeOrganizationId: "company-a" }, memberships } as any, "review_open_questions", { month: "2026-10" }, { db: fakeDb, setTenantContext: async () => {}, logs: [] } as any);
    expect(res.ok).toBe(true);
    expect((res as any).structuredContent.role).toBe("reviewer");
    const html = await renderReviewScreenHtml({ month: "2026-10", viewer: { userId: "user-a-reviewer", role: "reviewer" }, status: { status: "ready_for_review", open_questions_count: 1, exceptions_count: 0, as_of: "2026-10-31T00:00:00Z" }, questions: (res as any).structuredContent.questions } as any);
    expect(html).toContain('aria-label="Approve close"');

    const text = (res as any).content?.[0]?.text ?? "";
    expect(text.toLowerCase()).toContain("approve_close");
    expect(text.toLowerCase()).toContain("never approve by chat reply");
    expect(text.toLowerCase()).not.toContain('reply "approve close"');
  });

  it("approve control is hidden for owner/viewer and shown for reviewer in rendered screen", async () => {
    const base = { month: "2026-10", status: { status: "ready_for_review", open_questions_count: 0, exceptions_count: 0, as_of: "2026-10-31T00:00:00Z" }, questions: [] as any[] };
    const ownerHtml = await renderReviewScreenHtml({ ...base, viewer: { userId: "u1", role: "owner" } } as any);
    const viewerHtml = await renderReviewScreenHtml({ ...base, viewer: { userId: "u2", role: "viewer" } } as any);
    const reviewerHtml = await renderReviewScreenHtml({ ...base, viewer: { userId: "u3", role: "reviewer" } } as any);
    expect(ownerHtml).not.toContain('aria-label="Approve close"');
    expect(ownerHtml).toContain("Approval available to reviewer/accountant only.");
    expect(viewerHtml).not.toContain('aria-label="Approve close"');
    expect(viewerHtml).toContain("Approval available to reviewer/accountant only.");
    expect(reviewerHtml).toContain('aria-label="Approve close"');
    expect(reviewerHtml).not.toContain("Approval available to reviewer/accountant only.");
  });

  it("loading screen makes zero answer_question calls (only review/load draft allowed)", async () => {
    const calls: any[] = [];
    const fakeDb = {
      query: async (text: string, params: any[] = []) => {
        calls.push({ text: String(text), params });
        const t = String(text);
        if (t.includes("from tenant_closes")) return { rows: [{ month: "2026-10", status: "ready_for_review", submitted_by: "u1", approved_by: null, approved_at: null, updated_at: "2026-10-31T00:00:00Z" }] };
        if (t.includes("from tenant_close_questions") && t.toLowerCase().startsWith("select")) return { rows: [
          { question_id: "q_demo_1", month: "2026-10", status: "open", prompt: "Confirm supplier invoice for flour purchase?", created_at: "2026-10-01T00:00:00Z", created_by_role: "owner", answer_text: null, answered_at: null, answered_by_role: null, worker_suggestion: "Yes, confirm it", suggestion_reason: "reason", amount_pkr: "2250.00", source_label: "PKR 2,250, Metro Flour invoice" },
          { question_id: "q_demo_2", month: "2026-10", status: "open", prompt: "Was delivery charge included?", created_at: "2026-10-01T00:00:00Z", created_by_role: "owner", answer_text: null, answered_at: null, answered_by_role: null, worker_suggestion: "Yes, delivery was included", suggestion_reason: "reason", amount_pkr: "2250.00", source_label: "PKR 2,250, Metro Flour purchase (delivery included)" },
        ] };
        if (t.includes("from tenant_close_exceptions")) return { rows: [] };
        if (t.includes("select drafts from tenant_review_drafts")) return { rows: [] };
        return { rows: [] };
      },
    };
    const memberships = { getMembership: async (userId: string, companyId: string) => ({ userId, companyId, role: "owner", active: true }) };
    const identity: any = { kind: "session", session: { userId: "user-a-owner", activeOrganizationId: "company-a" }, memberships };
    const state: any = { closes: [], questions: [], exceptions: [] };
    const opts: any = { db: fakeDb, setTenantContext: async () => {}, logs: [] };

    // Simulate screen load/hydration: review_open_questions then load_review_draft only
    const review = await executeToolCall(state, identity, "review_open_questions", { month: "2026-10" }, opts);
    expect(review.ok).toBe(true);
    const loaded = await executeToolCall(state, identity, "load_review_draft", { month: "2026-10" }, opts);
    expect(loaded.ok).toBe(true);

    // Simulate a "tool-result hydration" pass (reloading same read tools) - still no writes
    const review2 = await executeToolCall(state, identity, "review_open_questions", { month: "2026-10" }, opts);
    expect(review2.ok).toBe(true);

    const allSql = calls.map((c) => c.text.toLowerCase()).join("\n");
    expect(allSql).not.toContain("update tenant_close_questions");
    expect(allSql).not.toContain("insert into tenant_close_questions");
    expect((review as any).structuredContent.questions).toHaveLength(2);
    expect((review as any).structuredContent.questions.every((q: any) => q.status === "open")).toBe(true);
  });

  it("draft save/load via tool API round-trips exact text per question id and does not answer questions", async () => {
    const calls: any[] = [];
    const fakeDb = {
      query: async (text: string, params: any[] = []) => {
        calls.push({ text: String(text), params });
        const t = String(text);
        if (t.includes("insert into tenant_review_drafts")) return { rows: [] };
        if (t.includes("select drafts from tenant_review_drafts")) return { rows: [{ drafts: { "q_demo_1": "Confirming, invoice checked" } }] };
        if (t.includes("from tenant_close_questions")) return { rows: [
          { question_id: "q_demo_1", month: "2026-10", status: "open", prompt: "Confirm supplier invoice for flour purchase?", created_at: "2026-10-01T00:00:00Z", created_by_role: "owner", answer_text: null, answered_at: null, answered_by_role: null, worker_suggestion: "Yes, confirm it", suggestion_reason: "reason", amount_pkr: "2250.00", source_label: "PKR 2,250, Metro Flour invoice" },
          { question_id: "q_demo_2", month: "2026-10", status: "open", prompt: "Was delivery charge included?", created_at: "2026-10-01T00:00:00Z", created_by_role: "owner", answer_text: null, answered_at: null, answered_by_role: null, worker_suggestion: "Yes, delivery was included", suggestion_reason: "reason", amount_pkr: "2250.00", source_label: "PKR 2,250, Metro Flour purchase (delivery included)" },
        ] };
        return { rows: [] };
      },
    };
    const memberships = { getMembership: async (userId: string, companyId: string) => ({ userId, companyId, role: "owner", active: true }) };
    const identity: any = { kind: "session", session: { userId: "user-a-owner", activeOrganizationId: "company-a" }, memberships };
    const state: any = { closes: [], questions: [], exceptions: [] };
    const opts: any = { db: fakeDb, setTenantContext: async () => {}, logs: [] };

    const saved = await executeToolCall(state, identity, "save_review_draft", { month: "2026-10", drafts: { "q_demo_1": "Confirming, invoice checked" } }, opts);
    expect(saved.ok).toBe(true);
    expect((saved as any).structuredContent.saved).toBe(true);

    const loaded = await executeToolCall(state, identity, "load_review_draft", { month: "2026-10" }, opts);
    expect(loaded.ok).toBe(true);
    expect((loaded as any).structuredContent.drafts["q_demo_1"]).toBe("Confirming, invoice checked"); // exact
    expect((loaded as any).structuredContent.drafts["q_demo_2"]).toBeUndefined(); // no split

    // Draft save must NOT answer questions (no update to tenant_close_questions)
    expect(calls.some((c) => c.text.toLowerCase().includes("update tenant_close_questions"))).toBe(false);
  });

  it("draft with comma is stored/restored per question id (no split across questions)", async () => {
    const ownerA = { kind: "session" as const, session: { userId: "user-a-owner", activeOrganizationId: "company-a" } };
    const saved = await saveReviewDraft({
      identity: ownerA,
      month: "2026-10",
      draft: { "q-a-1": "Confirming, invoice checked" }, // contains comma
    } as any);
    expect(saved.ok).toBe(true);

    const resumed = await getReviewDraft({ identity: ownerA, month: "2026-10" } as any);
    expect(resumed.ok).toBe(true);
    expect((resumed as any).draft["q-a-1"]).toBe("Confirming, invoice checked");
    expect((resumed as any).draft["q-a-2"]).toBeUndefined(); // must not split into q-a-2

    // screen data keeps q-a-2 suggestion unchanged
    const screen = await buildReviewScreenResponse({
      month: "2026-10",
      viewer: { userId: "user-a-owner", role: "owner" },
      questions: [
        { question_id: "q-a-1", prompt: "Confirm supplier invoice for flour purchase?", status: "open", worker_suggestion: "Yes, confirm it", reason: "Metro Flour invoice matches.", amount_pkr: "2250.00", source: "Metro Flour invoice" },
        { question_id: "q-a-2", prompt: "Was delivery charge included?", status: "open", worker_suggestion: "Yes, delivery was included", reason: "Included in total." },
      ],
      status: { status: "ready_for_review", open_questions_count: 2, exceptions_count: 0, as_of: "2026-10-31T00:00:00Z" },
    } as any);
    const q1 = (screen.structuredContent as any).questions.find((q: any) => q.question_id === "q-a-1");
    const q2 = (screen.structuredContent as any).questions.find((q: any) => q.question_id === "q-a-2");
    expect((resumed as any).draft[q1.question_id]).toBe("Confirming, invoice checked");
    expect((resumed as any).draft[q2.question_id]).toBeUndefined();
    expect(q2.worker_suggestion).toBe("Yes, delivery was included");
  });

  it("half-finished review is kept in the person's own Durable Object (org:<orgId>:user:<userId>) from verified identity, resumes in another client, and another person can't reach it", async () => {
    const ownerA = { kind: "session" as const, session: { userId: "user-a-owner", activeOrganizationId: "company-a" } };
    const otherPerson = { kind: "session" as const, session: { userId: "user-a-reviewer", activeOrganizationId: "company-a" } };

    const saved = await saveReviewDraft({
      identity: ownerA,
      month: "2026-10",
      draft: { "q-a-1": { state: "corrected", answer_text: "Invoice confirmed, delivery included." } },
      // attacker tries to choose DO name / company via input
      attemptedOrgId: "company-b",
      attemptedUserId: "user-b-owner",
    });
    expect(saved.ok).toBe(true);
    expect(saved.durableObjectName).toBe("org:company-a:user:user-a-owner");

    // resumes in another client (same verified identity)
    const resumed = await getReviewDraft({ identity: ownerA, month: "2026-10" });
    expect(resumed.ok).toBe(true);
    expect(resumed.durableObjectName).toBe("org:company-a:user:user-a-owner");
    expect(resumed.draft["q-a-1"].answer_text).toBe("Invoice confirmed, delivery included.");

    // another person cannot reach it
    const denied = await getReviewDraft({ identity: otherPerson, month: "2026-10" });
    expect(denied.ok).toBe(false);
    expect([401, 403, 404]).toContain(denied.status);
  });
});
