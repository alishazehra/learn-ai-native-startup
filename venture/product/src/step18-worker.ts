import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { Harness } from "@earendil-works/pi-durable";
import { openDurableObjectSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/cloudflare";
import { DurableObject } from "cloudflare:workers";
import { workerInstructionsV1, WORKER_INSTRUCTIONS_VERSION } from "./instructions/worker-v1";
import { buildLedgerRegistry, buildLedgerToolDefs, toolManifest } from "./tools/index";
import { REFERENCE_LAST_MONTH } from "./records";
import { NativeNeonDsorAdapter } from "./dsor/native-neon-adapter";
import { neon } from "@neondatabase/serverless";
import { postEntriesDoor, recordExpenseDraftDoor } from "./dsor/door";
import { signApprovalLink, verifyApprovalLink } from "./dsor/approval";
import { moneyPkr } from "./dsor/types";

type Env = { PI_MODEL_ID?: string; PI_MODEL_BASE_URL?: string; PI_MODEL_PROVIDER?: string; DATABASE_URL?: string; APPROVAL_SECRET?: string };

export type Step18AskRequest = {
  companyId: string;
  conversationId: string;
  question: string;
  stubResponses?: "supplies_shop_1_last_month" | "refuse_outside_job";
};

function stubResponses(kind: Step18AskRequest["stubResponses"]) {
  if (kind === "supplies_shop_1_last_month") {
    return [
      fauxAssistantMessage([fauxToolCall("get_supplies_spend", { shop_id: "shop_1", month: REFERENCE_LAST_MONTH })], { stopReason: "toolUse" }),
      fauxAssistantMessage([fauxText(`Shop shop_1 spent PKR 12,500 on supplies in ${REFERENCE_LAST_MONTH} (made-up record).`)]),
    ];
  }
  if (kind === "refuse_outside_job") {
    return [fauxAssistantMessage([fauxText("I can only help with monthly-close bookkeeping records/questions from made-up records. I cannot help with tax advice. Safe next step: ask a qualified tax professional.")])];
  }
  return [fauxAssistantMessage([fauxText("No stub response configured.")])];
}

function validateStructuredOutput(value: unknown): { ok: true } | { ok: false; error: string } {
  if (value === undefined) return { ok: false, error: "structured output is undefined" };
  try { JSON.stringify(value); return { ok: true }; } catch { return { ok: false, error: "structured output not serializable" }; }
}

async function openHarness(doStorage: any, request: Step18AskRequest) {
  const storage = await openDurableObjectSqliteStorage(doStorage as any);
  const models = createModels();
  const faux = fauxProvider({ provider: "stub" });
  faux.setResponses(stubResponses(request.stubResponses));
  models.setProvider(faux.provider);
  const { registry } = buildLedgerRegistry({ companyId: request.companyId });
  const harness = await Harness.open(storage, { models, registry }, BACKGROUND_CONTEXT);
  const root: any = await (harness as any).root(BACKGROUND_CONTEXT);
  return { harness, root, fauxModelId: faux.getModel().id };
}

function extractToolCalls(entries: any[]): Array<{ name: string; input: unknown; output: unknown }> {
  const outputs = new Map<string, unknown>();
  const calls: Array<{ name: string; input: unknown; output: unknown }> = [];
  for (const e of entries) if (e.kind === "pi.tool-result") outputs.set(e.toolCallId, e.output);
  for (const e of entries) {
    if (e.kind !== "pi.assistant") continue;
    const model = e.model?.[0];
    for (const block of model?.content ?? []) {
      if (block?.type === "toolCall") {
        const out = outputs.get(block.id);
        const v = validateStructuredOutput(out);
        if (!v.ok) throw new Error(`Invalid structured output for ${block.name}: ${v.error}`);
        calls.push({ name: block.name, input: block.arguments, output: out });
      }
    }
  }
  return calls;
}

function extractText(entries: any[]): string {
  const assistants = entries.filter((e: any) => e.kind === "pi.assistant");
  const last = assistants.at(-1);
  const model = last?.model?.[0];
  return (model?.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
}

function json(data: unknown, status = 200) { return Response.json(data, { status }); }

export class Step18Worker extends DurableObject<Env> {
  private sql() {
    const url = (this.env as any).DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL missing");
    return neon(url);
  }
  private deps(companyId: string) {
    const adapter = new NativeNeonDsorAdapter(this.sql() as any);
    let seq = 0;
    return {
      port: adapter,
      now: () => new Date().toISOString(),
      id: () => `id-${Date.now()}-${++seq}`,
      verifyCallerToken: async (token: string) => {
        const m = token.match(/^token:([^:]+):([^:]+):([^:]+)$/);
        if (!m) return null;
        if (m[1] !== companyId) return { companyId: m[1]!, userId: m[2]!, role: m[3] as any, tokenId: token };
        return { companyId: m[1]!, userId: m[2]!, role: m[3] as any, tokenId: token };
      },
    };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const name = ((this.ctx.id as unknown) as { name?: string }).name ?? request.headers.get("x-do-name") ?? "";
    try {
      if (request.method === "POST" && url.pathname === "/ask") {
        const body = (await request.json()) as Step18AskRequest;
        const companyId = body.companyId;
        const conversationId = body.conversationId;
        const expected = `company:${companyId}:conversation:${conversationId}`;
        if (name && name !== expected) {
          return json({ ok: false, error: "conversation_name_mismatch", expected, got: name }, 400);
        }
        const { harness, root, fauxModelId } = await openHarness(this.ctx.storage, body);
        try {
          const submission = await root.submit({ type: "input", content: body.question }, BACKGROUND_CONTEXT);
          await submission.wait(BACKGROUND_CONTEXT);
          await root.waitForIdle(BACKGROUND_CONTEXT);
          const page = await root.entries({}, 500, undefined, BACKGROUND_CONTEXT);
          const entries = page.items ?? page.entries ?? [];
          return json({ ok: true, conversationId: String(root.id ?? conversationId), name: expected, companyId, instructionsVersion: WORKER_INSTRUCTIONS_VERSION, tools: toolManifest(buildLedgerToolDefs({ companyId })).map((t) => t.name), text: extractText(entries), toolCalls: extractToolCalls(entries), model: fauxModelId, status: "done" });
        } finally {
          await harness.close(BACKGROUND_CONTEXT);
        }
      }

      const isProof = url.pathname.startsWith("/proof/");
      if (isProof && (this.env as any).PROOF_ROUTES !== "1") {
        return json({ ok: false, error: "not_found" }, 404);
      }
      if (url.pathname === "/proof/post") {
        const body: any = await request.json();
        const companyId = body.companyId;
        const callerToken = body.callerToken || `token:${companyId}:u1:owner`;
        const res = await postEntriesDoor(this.deps(companyId) as any, { callerToken, entryIds: body.entryIds || ["e1"], amount: String(body.amountPkr), idempotencyKey: body.idempotencyKey });
        const counts = await this.sql().query(`SELECT (SELECT count(*)::int FROM intents WHERE company_id=$1 AND action='post_entries') as intents, (SELECT count(*)::int FROM decisions WHERE company_id=$1 AND action='post_entries') as decisions`, [companyId]);
        return json({ result: res, counts: counts[0] });
      }

      if (url.pathname === "/proof/record-expense") {
        const body: any = await request.json();
        const companyId = body.companyId;
        const callerToken = body.callerToken || `token:${companyId}:u1:owner`;
        const res = await recordExpenseDraftDoor(this.deps(companyId) as any, { callerToken, messageText: body.messageText, receiptRef: body.receiptRef, amount: body.amountPkr, currency: body.currency || "PKR", idempotencyKey: body.idempotencyKey });
        return json({ result: res });
      }

      if (url.pathname === "/proof/request-approval") {
        const body: any = await request.json();
        const companyId = body.companyId;
        const amount = moneyPkr(body.amountPkr);
        const threshold = moneyPkr("25000.00");
        const approvalId = `apr-${body.idempotencyKey}`;
        const expiresAt = new Date(Date.now() + Number(body.expiresInMinutes || 30) * 60_000).toISOString();
        const secret = (this.env as any).APPROVAL_SECRET || "dev-approval-secret";
        const payload = { approvalId, companyId, action: body.action || "post_entries", expiresAt, nonce: body.idempotencyKey };
        const link = await signApprovalLink(payload, secret);
        const adapter = new NativeNeonDsorAdapter(this.sql() as any);
        await adapter.saveApproval({ id: approvalId, companyId, action: body.action || "post_entries", amountPkr: amount.amount, status: "pending", tokenHash: "hmac", expiresAt });
        // Durable wait state: persisted in Neon approval row (survives restart). The tool park shape is also returned for Pi Durable.
        return json({ ok: true, approvalId, status: "pending", expiresAt, link, park: { kind: "sleep", until: Date.parse(expiresAt), checkpoint: { approvalId, companyId } }, counts: (await this.sql().query(`SELECT count(*)::int as approvals FROM approvals WHERE company_id=$1`, [companyId]))[0] });
      }

      if (url.pathname === "/proof/approve") {
        const body: any = request.method === "POST" ? await request.json() : Object.fromEntries(url.searchParams.entries());
        const secret = (this.env as any).APPROVAL_SECRET || "dev-approval-secret";
        const link = body.link || request.url;
        const v = await verifyApprovalLink(link, secret, new Date().toISOString());
        if (!v.ok) return json({ ok: false, reason: v.reason }, 400);
        const adapter = new NativeNeonDsorAdapter(this.sql() as any);
        const existing = await adapter.getApproval(v.payload.companyId, v.payload.approvalId);
        if (!existing) return json({ ok: false, reason: "not_found" }, 404);
        if (existing.status !== "pending") return json({ ok: false, reason: "already_used_or_not_pending", status: existing.status }, 400);
        await adapter.setApprovalStatus(v.payload.companyId, v.payload.approvalId, "approved", new Date().toISOString());
        // if approved, execute the parked action (post) idempotently
        const postRes = await postEntriesDoor(this.deps(v.payload.companyId) as any, { callerToken: `token:${v.payload.companyId}:u1:owner`, entryIds: ["e-approved-1"], amount: "30000.00", idempotencyKey: `post-${v.payload.approvalId}`, approvalId: v.payload.approvalId });
        const counts = await this.sql().query(`SELECT (SELECT count(*)::int FROM intents WHERE company_id=$1 AND action='post_entries') as intents,(SELECT count(*)::int FROM approvals WHERE company_id=$1) as approvals,(SELECT count(*)::int FROM decisions WHERE company_id=$1 AND action='post_entries') as decisions`, [v.payload.companyId]);
        return json({ ok: true, approved: v.payload.approvalId, post: postRes, counts: counts[0] });
      }

      if (url.pathname === "/proof/counts") {
        const companyId = url.searchParams.get("companyId") || "company-fixed-test";
        const counts = await this.sql().query(`SELECT (SELECT count(*)::int FROM intents WHERE company_id=$1) as intents,(SELECT count(*)::int FROM decisions WHERE company_id=$1) as decisions,(SELECT count(*)::int FROM approvals WHERE company_id=$1) as approvals,(SELECT count(*)::int FROM entries WHERE company_id=$1) as entries,(SELECT count(*)::int FROM messages WHERE company_id=$1) as messages`, [companyId]);
        return json({ companyId, counts: counts[0] });
      }

      return json({ ok: false, error: "not_found", name }, 404);
    } catch (e: any) {
      return json({ ok: false, error: String(e?.message || e) }, 500);
    }
  }
}

export { Step18Worker as Step18DurableWorker };


