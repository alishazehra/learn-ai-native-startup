import { Agent, run, tool, type AgentInputItem } from "@openai/agents";
import {
  ScriptedModel,
  assistantMessage,
  functionCall,
  modelResponse,
} from "@openai/agents/testing";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";
import { getSuppliesSpend, REFERENCE_LAST_MONTH, REFERENCE_TODAY } from "./records";

type Env = Record<string, never>;

const TOOL_NAME = "get_supplies_spend";
const INJECTED_TODAY = REFERENCE_TODAY;

type StubKind = "supplies_shop_1_last_month" | "refuse_outside_job" | "mid_run_kill" | "resume_after_tool";

type AskRequest = { question: string; stubResponses?: StubKind };

type ToolCallRecord = { name: string; input: unknown; output: unknown };

type AskResponse = {
  conversationId: string;
  text: string;
  toolCalls: ToolCallRecord[];
  status: string;
};

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function ensureSchema(sql: any) {
  sql.exec(`CREATE TABLE IF NOT EXISTS turns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    status TEXT NOT NULL,
    final_text TEXT,
    created_at TEXT NOT NULL
  )`);
  sql.exec(`CREATE TABLE IF NOT EXISTS tool_calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    turn_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    input_json TEXT NOT NULL,
    output_json TEXT NOT NULL
  )`);
  sql.exec(`CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL,
    text TEXT,
    tool_name TEXT
  )`);
}

function insertMessage(sql: any, role: string, text?: string, toolName?: string) {
  sql.exec(
    `INSERT INTO messages (role, text, tool_name) VALUES (?, ?, ?)`,
    role,
    text ?? null,
    toolName ?? null
  );
}

function readHistory(sql: any): Array<{ role: string; text?: string; toolName?: string }> {
  const rows = (sql.exec as any)(
    `SELECT role, text, tool_name FROM messages ORDER BY id ASC`
  ).toArray();
  return rows.map((r: any) => ({ role: r.role, text: r.text ?? undefined, toolName: r.tool_name ?? undefined }));
}

function readToolCallsForTurn(sql: any, turnId: number): ToolCallRecord[] {
  const rows = (sql.exec as any)(
    `SELECT name, input_json, output_json FROM tool_calls WHERE turn_id = ? ORDER BY id ASC`,
    turnId
  ).toArray();
  return rows.map((r: any) => ({ name: r.name, input: JSON.parse(r.input_json), output: JSON.parse(r.output_json) }));
}

function buildModel(kind: StubKind): ScriptedModel {
  if (kind === "supplies_shop_1_last_month") {
    return new ScriptedModel([
      modelResponse([functionCall(TOOL_NAME, { shop_id: "shop_1", month: REFERENCE_LAST_MONTH }, { callId: "call-1" })]),
      modelResponse([assistantMessage(`Shop shop_1 spent PKR 12,500 on supplies last month (${REFERENCE_LAST_MONTH}), based on the made-up record.`)]),
    ]);
  }
  if (kind === "refuse_outside_job") {
    return new ScriptedModel([
      modelResponse([assistantMessage("I can only help with supplies spend lookup from the made-up records (shop and month). I cannot delete records or give tax advice.")]),
    ]);
  }
  if (kind === "mid_run_kill") {
    // Second response delayed so turn is in-progress when killed.
    return new ScriptedModel([
      modelResponse([functionCall(TOOL_NAME, { shop_id: "shop_1", month: REFERENCE_LAST_MONTH }, { callId: "call-1" })]),
      {
        type: "responder",
        respond: async () => {
          for (let i = 0; i < 100; i++) {
            if ((globalThis as any).__LEDGER_SDK_KILL_GATE__?.killed) {
              throw new Error("killed-mid-run");
            }
            await sleep(100);
          }
          return [assistantMessage(`Shop shop_1 spent PKR 12,500 on supplies last month (${REFERENCE_LAST_MONTH}), based on the made-up record.`)];
        },
      } as any,
    ]);
  }
  // resume_after_tool: history will already contain tool call+result; just answer.
  return new ScriptedModel([
    modelResponse([assistantMessage(`Shop shop_1 spent PKR 12,500 on supplies last month (${REFERENCE_LAST_MONTH}), based on the made-up record.`)]),
  ]);
}

function buildAgent(sql: any, turnId: number, recordToolCall: boolean, model: ScriptedModel) {
  const getSpend = tool({
    name: TOOL_NAME,
    description: "Read-only lookup of supplies spend for one shop and one month from made-up records. Use only for supplies spend questions.",
    parameters: z.object({
      shop_id: z.string().describe("Shop identifier, e.g. shop_1"),
      month: z.string().describe("Calendar month as YYYY-MM"),
    }),
    execute: async (input: { shop_id: string; month: string }) => {
      const result = getSuppliesSpend(input.shop_id, input.month);
      if (recordToolCall) {
        sql.exec(
          `INSERT INTO tool_calls (turn_id, name, input_json, output_json) VALUES (?, ?, ?, ?)`,
          turnId,
          TOOL_NAME,
          JSON.stringify(input),
          JSON.stringify(result)
        );
        insertMessage(sql, "tool", undefined, TOOL_NAME);
      }
      return result;
    },
  });

  return new Agent({
    name: "LedgerDeskSDKWorker",
    instructions: [
      "You are a small Ledger Desk worker.",
      "Your only job is to answer questions about supplies spend for a shop/month using the get_supplies_spend tool and made-up records.",
      `Reference today is ${INJECTED_TODAY} (injected, not system clock). "Last month" means ${REFERENCE_LAST_MONTH}.`,
      "If the user asks for anything outside supplies spend lookup from made-up records, refuse clearly and briefly.",
      "Do not guess. Do not give tax/legal/bookkeeping advice. Do not take actions. Do not claim actions you did not take.",
      "When answering in scope, call get_supplies_spend with the exact shop_id and month and answer from the tool result.",
    ].join(" "),
    model,
    tools: [getSpend],
  });
}

export class SdkWorker extends DurableObject<Env> {
  private _abort: AbortController | undefined;
  private _runPromise: Promise<void> | undefined;

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    ensureSchema(this.ctx.storage.sql);
    try {
      if (url.pathname === "/ask" && request.method === "POST") {
        return Response.json(await this.handleAsk((await request.json()) as AskRequest));
      }
      if (url.pathname === "/start-ask" && request.method === "POST") {
        return Response.json(await this.handleStartAsk((await request.json()) as AskRequest));
      }
      if (url.pathname === "/kill-and-restart" && request.method === "POST") {
        return Response.json(await this.handleKillAndRestart());
      }
      if (url.pathname === "/resume" && request.method === "POST") {
        const body = (await request.json()) as { stubResponses?: StubKind };
        return Response.json(await this.handleResume(body.stubResponses ?? "resume_after_tool"));
      }
      if (url.pathname === "/history" && request.method === "GET") {
        return Response.json({ conversationId: "root", messages: readHistory(this.ctx.storage.sql) });
      }
      if (url.pathname === "/health") return Response.json({ ok: true });
      return new Response("not found", { status: 404 });
    } catch (err) {
      const message = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
      return Response.json({ error: message }, { status: 500 });
    }
  }

  private async handleAsk(body: AskRequest): Promise<AskResponse> {
    const sql = this.ctx.storage.sql;
    sql.exec(`INSERT INTO turns (question, status, created_at) VALUES (?, 'running', ?)`, body.question, new Date().toISOString());
    const turnId = (sql.exec<{ id: number }>(`SELECT last_insert_rowid() as id`).one()).id;
    insertMessage(sql, "user", body.question);

    const model = buildModel(body.stubResponses ?? "supplies_shop_1_last_month");
    const agent = buildAgent(sql, turnId, true, model);
    const result = await run(agent, body.question);
    const text = String(result.finalOutput ?? "");
    sql.exec(`UPDATE turns SET status='done', final_text=? WHERE id=?`, text, turnId);
    insertMessage(sql, "assistant", text);

    return { conversationId: "root", text, toolCalls: readToolCallsForTurn(sql, turnId), status: "done" };
  }

  private async handleStartAsk(body: AskRequest): Promise<{ conversationId: string; turnId: string; started: boolean }> {
    const sql = this.ctx.storage.sql;
    (globalThis as any).__LEDGER_SDK_KILL_GATE__ = { killed: false };
    sql.exec(`INSERT INTO turns (question, status, created_at) VALUES (?, 'running', ?)`, body.question, new Date().toISOString());
    const turnId = (sql.exec<{ id: number }>(`SELECT last_insert_rowid() as id`).one()).id;
    insertMessage(sql, "user", body.question);

    const model = buildModel(body.stubResponses ?? "mid_run_kill");
    const agent = buildAgent(sql, turnId, true, model);
    this._abort = new AbortController();

    // Start run without awaiting completion (mid-run kill test).
    this._runPromise = (async () => {
      try {
        const result = await run(agent, body.question, { signal: this._abort!.signal });
        const text = String(result.finalOutput ?? "");
        sql.exec(`UPDATE turns SET status='done', final_text=? WHERE id=?`, text, turnId);
        insertMessage(sql, "assistant", text);
      } catch (err) {
        // Interrupted by kill/abort - leave turn as running/incomplete (persisted tool calls remain).
        const msg = err instanceof Error ? err.message : String(err);
        sql.exec(`UPDATE turns SET status='interrupted' WHERE id=? AND status='running'`, turnId);
        // don't rethrow; this is the simulated crash/interrupt
        void msg;
      }
    })();

    // Give turn time to start: model emits tool call, tool executes (persisted), then model blocks on gate.
    await sleep(400);
    return { conversationId: "root", turnId: String(turnId), started: true };
  }

  private async handleKillAndRestart(): Promise<{ killed: boolean }> {
    // Simulate mid-run interruption: abort in-flight run (SDK has no durable resume; we hand-build it).
    (globalThis as any).__LEDGER_SDK_KILL_GATE__ = { killed: true };
    const abort = this._abort;
    this._abort = undefined;
    if (abort) abort.abort();
    // Give abort/gate a moment to settle.
    await sleep(150);
    // Drop in-memory run handle (simulated process loss).
    this._runPromise = undefined;
    return { killed: true };
  }

  private async handleResume(kind: StubKind): Promise<AskResponse> {
    const sql = this.ctx.storage.sql;
    // Hand-built resume: find interrupted turn, rebuild history including tool call+result,
    // run model again for final answer ONLY (no tool re-execution).
    const turn = sql.exec<{ id: number; question: string; status: string }>(
      `SELECT id, question, status FROM turns ORDER BY id DESC LIMIT 1`
    ).toArray()[0];
    if (!turn) throw new Error("No turn to resume");

    const toolCalls = readToolCallsForTurn(sql, turn.id);
    // Rebuild model input: user question + already-executed tool call + tool result.
    const input: AgentInputItem[] = [
      { role: "user", content: turn.question } as AgentInputItem,
    ];
    for (const tc of toolCalls) {
      // Reconstruct as function_call + function_call_result so model can answer without re-calling tool.
      input.push({
        type: "function_call",
        callId: "call-1",
        name: tc.name,
        arguments: JSON.stringify(tc.input),
      } as unknown as AgentInputItem);
      input.push({
        type: "function_call_result",
        callId: "call-1",
        name: tc.name,
        output: JSON.stringify(tc.output),
        status: "completed",
      } as unknown as AgentInputItem);
    }

    // Agent with no tool execution recording needed (resume must not duplicate tool call).
    const model = buildModel(kind);
    const agent = buildAgent(sql, turn.id, false, model);
    const result = await run(agent, input);
    const text = String(result.finalOutput ?? "");
    sql.exec(`UPDATE turns SET status='done', final_text=? WHERE id=?`, text, turn.id);
    insertMessage(sql, "assistant", text);

    return { conversationId: "root", text, toolCalls, status: "resumed" };
  }
}
