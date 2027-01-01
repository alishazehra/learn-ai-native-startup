import { z } from "zod";
import { can, resolveTenant } from "../tenant/context";
import type { AuthSession, Membership, MembershipStore, ResolvedTenant, Role } from "../tenant/types";

// Step 21 canonical MCP/worker-shared tool contracts (Phase 2 local).
// Company/user identity comes only from verified session -> tenant resolution.

export type ToolName =
  | "get_close_status"
  | "list_open_questions"
  | "answer_question"
  | "list_exceptions"
  | "approve_close"
  | "record_expense"
  | "ask_books"
  | "review_open_questions"
  | "save_review_draft"
  | "load_review_draft"
  | "start_close"
  | "get_job_status";

export type ToolHint = { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };

export type ToolDef = {
  name: ToolName;
  title: string;
  description: string;
  inputSchema: z.ZodTypeAny;
  annotations: ToolHint;
  rolesAllowed: Role[];
};

export type McpOk = { ok: true; status: 200; content: [{ type: "text"; text: string }]; structuredContent: Record<string, any> };
export type McpErr = { ok: false; status: 400 | 401 | 403 | 404 | 409; error: { code: string; message: string; next: string; field?: string }; content: [{ type: "text"; text: string }]; structuredContent: Record<string, any> };
export type McpResult = McpOk | McpErr;

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM, e.g. 2026-10.");
const ymd = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Use YYYY-MM-DD.");
const idem = z.string().min(8).max(128);
const amountPkr = z.string().regex(/^\d+(\.\d{1,2})?$/, "Use exact decimal string like 100.00").max(12);
const category = z.enum(["supplies", "rent", "utilities", "transport", "packaging", "salary_wages", "bank_charges", "other_business"]);
const askQueryType = z.enum(["spend_by_category", "spend_by_supplier", "cash_position", "profit_period", "period_comparison"]);

export const REVIEW_SCREEN_RESOURCE_URI = "ui://ledger-desk/review-open-questions.html";

export const toolDefs: ToolDef[] = [
  {
    name: "review_open_questions",
    title: "Review open questions",
    description: "Show the month's open close questions for review in a screen (with text fallback). Returns the same items and actions as text. Use when owner asks what is needed for monthly close. Accept/correct/approve are separate checked tool calls.",
    inputSchema: z.object({ month }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer", "viewer"],
  },
  {
    name: "save_review_draft",
    title: "Save review draft",
    description: "Save a half-finished close review draft for the signed-in person. Draft only; does not answer or approve anything. Stored per question id as exact text.",
    inputSchema: z.object({ month, drafts: z.record(z.string(), z.string()).default({}) }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer", "viewer"],
  },
  {
    name: "load_review_draft",
    title: "Load review draft",
    description: "Load the signed-in person's saved close review draft. Read-only; returns per-question-id draft text exactly as saved.",
    inputSchema: z.object({ month }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer", "viewer"],
  },
  {
    name: "get_close_status",
    title: "Get close status",
    description: "Read month close status/blockers for the signed-in company. Use for 'what is left for close?' or 'is it ready to approve?'. Read-only status check; do not use to approve or change data. When status is blocked, also call list_open_questions and list_exceptions and show the pending items to the user.",
    inputSchema: z.object({ month }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer", "viewer"],
  },
  {
    name: "list_open_questions",
    title: "List open questions",
    description: "Read open close questions for the signed-in company. Use to see what needs answers. Do not use to answer or access another company.",
    inputSchema: z.object({ month, status: z.enum(["open", "answered", "all"]).default("open"), limit: z.number().int().min(1).max(50).default(20) }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer", "viewer"],
  },
  {
    name: "answer_question",
    title: "Answer question",
    description: "Record an answer to a specific open question for the signed-in company. Data only; no posting/approval.",
    inputSchema: z.object({ question_id: z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/), answer_text: z.string().min(1).max(500), idempotency_key: idem }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer"],
  },
  {
    name: "list_exceptions",
    title: "List exceptions",
    description: "Read close exceptions/mismatches for the signed-in company. Do not use to post/approve.",
    inputSchema: z.object({ month, severity: z.enum(["low", "medium", "high", "all"]).default("all"), limit: z.number().int().min(1).max(50).default(20) }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer", "viewer"],
  },
  {
    name: "approve_close",
    title: "Approve close",
    description: "Approve a month's close for the signed-in company (irreversible action). Asks for confirmation first (two-call fallback: returns confirmation prompt + sealed request_state + confirmation_code; second call confirms). Reviewer/owner only. Maker-checker: submitter cannot approve their own close. Do not use for status/readiness questions.",
    inputSchema: z.object({
      month,
      approval_note: z.string().max(300).optional(),
      idempotency_key: idem,
      request_state: z.string().max(4096).optional(),
      confirmation_code: z.string().max(64).optional(),
      confirmation: z.enum(["yes", "confirm", "approve"]).optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer"],
  },
  {
    name: "record_expense",
    title: "Record expense",
    description: "Record an expense draft/pending for the signed-in company. Data only; no posting. Returns structured record.",
    inputSchema: z.object({
      amount_pkr: amountPkr,
      currency: z.literal("PKR"),
      category,
      merchant: z.string().max(80).optional(),
      note: z.string().max(300).optional(),
      expense_date: ymd,
      receipt_ref: z.string().max(120).optional(),
      idempotency_key: idem,
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer"],
  },
  {
    name: "ask_books",
    title: "Ask books",
    description: "Answer fixed financial questions from company books. Code computes exact decimals; cites period/as_of/entries. No free-form SQL. Viewer gets totals only; payroll lines owner-only. Always show the returned entry lines in the answer (date, amount, category/supplier, description).",
    inputSchema: z.object({
      query_type: askQueryType,
      period_start: ymd,
      period_end: ymd,
      category: category.optional(),
      supplier: z.string().max(80).optional(),
      compare_period_start: ymd.optional(),
      compare_period_end: ymd.optional(),
    }).strict().superRefine((v, ctx) => {
      if (v.query_type === "spend_by_category" && !v.category) ctx.addIssue({ code: "custom", path: ["category"], message: "category is required for spend_by_category" });
      if (v.query_type === "spend_by_supplier" && !v.supplier) ctx.addIssue({ code: "custom", path: ["supplier"], message: "supplier is required for spend_by_supplier" });
      if (v.query_type === "period_comparison" && (!v.compare_period_start || !v.compare_period_end)) ctx.addIssue({ code: "custom", path: ["compare_period_start"], message: "compare_period_start/end required for period_comparison" });
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer", "viewer"],
  },
  {
    name: "start_close",
    title: "Start close",
    description: "Start the monthly close as long-running work (task). Returns a task handle at once; the Step 19 Workflow runs in background with the tenant envelope. Use get_job_status to poll when Tasks are not supported.",
    inputSchema: z.object({ month, idempotency_key: idem }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer"],
  },
  {
    name: "get_job_status",
    title: "Get job status",
    description: "Read status of a long-running close task for the signed-in company. Fallback for clients without Tasks support. Same status as the task handle.",
    inputSchema: z.object({ task_id: z.string().min(1).max(200) }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    rolesAllowed: ["owner", "reviewer", "viewer"],
  },
];

export function getToolDef(name: string): ToolDef | undefined {
  return toolDefs.find((t) => t.name === name);
}

export const resources = [
  { uri: "ledger://company/chart-of-accounts", name: "Chart of accounts", description: "Company chart of accounts (tenant-scoped).", mimeType: "application/json" },
  { uriTemplate: "ledger://company/month-report/{month}", name: "Month report", description: "Company month report for YYYY-MM (tenant-scoped).", mimeType: "application/json" },
  { uri: REVIEW_SCREEN_RESOURCE_URI, name: "Review open questions screen", description: "MCP App screen for monthly close question review (text fallback available).", mimeType: "text/html;profile=mcp-app" },
] as const;

export const promptDef = {
  name: "Prepare this month's close",
  description: "Routine close-prep prompt. Calls status/questions/exceptions; does not approve or post.",
  arguments: [{ name: "month", description: "YYYY-MM (optional; defaults to current month)", required: false }],
} as const;
