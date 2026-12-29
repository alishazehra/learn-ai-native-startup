import { Agent, run, tool } from "@openai/agents";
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
type AskResponse = { conversationId: string; text: string; toolCalls: ToolCallRecord[]; status: string };

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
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
  return new ScriptedModel([
    modelResponse([assistantMessage(`Shop shop_1 spent PKR 12,500 on supplies last month (${REFERENCE_LAST_MONTH}), based on the made-up record.`)]),
  ]);
}

function buildAgent(model: ScriptedModel) {
  const getSpend = tool({
    name: TOOL_NAME,
    description: "Read-only lookup of supplies spend for one shop and one month from made-up records. Use only for supplies spend questions.",
    parameters: z.object({
      shop_id: z.string().describe("Shop identifier, e.g. shop_1"),
      month: z.string().describe("Calendar month as YYYY-MM"),
    }),
    execute: async (input: { shop_id: string; month: string }) => {
      return getSuppliesSpend(input.shop_id, input.month);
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

function normalizeOutput(out: any): unknown {
  if (out && typeof out === "object" && out.type === "text" && typeof out.text === "string") {
    try { return JSON.parse(out.text); } catch { return out.text; }
  }
  if (typeof out === "string") {
    try { return JSON.parse(out); } catch { return out; }
  }
  return out;
}

function extractToolCalls(result: any): ToolCallRecord[] {
  // Best-effort from in-memory run result only (no durability). Not persisted.
  const calls: ToolCallRecord[] = [];
  const items = result?.newItems ?? [];
  for (const item of items) {
    const raw = item?.rawItem ?? item;
    if (item?.type === "tool_call_item") {
      const name = raw?.name ?? TOOL_NAME;
      let input: unknown = raw?.arguments;
      try { if (typeof input === "string") input = JSON.parse(input); } catch {}
      calls.push({ name, input, output: undefined });
    }
    if (item?.type === "tool_call_output_item") {
      const out = raw?.output ?? item?.output ?? raw;
      for (let i = calls.length - 1; i >= 0; i--) {
        const c = calls[i]; if (c && c.output === undefined) { c.output = normalizeOutput(out); break; }
      }
    }
  }
  return calls;
}

export class SdkWorker extends DurableObject<Env> {
  private _abort: AbortController | undefined;
  private _runPromise: Promise<void> | undefined;

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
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
        return Response.json(await this.handleResume());
      }
      if (url.pathname === "/history" && request.method === "GET") {
        // No durable history stored (by instruction: no hand-built durability).
        return Response.json({ conversationId: "root", messages: [] });
      }
      if (url.pathname === "/health") return Response.json({ ok: true });
      return new Response("not found", { status: 404 });
    } catch (err) {
      const message = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
      return Response.json({ error: message }, { status: 500 });
    }
  }

  private async handleAsk(body: AskRequest): Promise<AskResponse> {
    const model = buildModel(body.stubResponses ?? "supplies_shop_1_last_month");
    const agent = buildAgent(model);
    const result = await run(agent, body.question);
    const text = String(result.finalOutput ?? "");
    return { conversationId: "root", text, toolCalls: extractToolCalls(result), status: "done" };
  }

  private async handleStartAsk(body: AskRequest): Promise<{ conversationId: string; turnId: string; started: boolean }> {
    (globalThis as any).__LEDGER_SDK_KILL_GATE__ = { killed: false };
    const model = buildModel(body.stubResponses ?? "mid_run_kill");
    const agent = buildAgent(model);
    this._abort = new AbortController();

    // Start run without awaiting completion. No durable persistence.
    this._runPromise = (async () => {
      try {
        await run(agent, body.question, { signal: this._abort!.signal });
      } catch {
        // Interrupted. No persisted state.
      }
    })();

    await sleep(400);
    return { conversationId: "root", turnId: "in-memory", started: true };
  }

  private async handleKillAndRestart(): Promise<{ killed: boolean }> {
    (globalThis as any).__LEDGER_SDK_KILL_GATE__ = { killed: true };
    const abort = this._abort;
    this._abort = undefined;
    if (abort) abort.abort();
    await sleep(150);
    // Simulated process loss: drop in-memory handle. No durable state exists.
    this._runPromise = undefined;
    return { killed: true };
  }

  private async handleResume(): Promise<AskResponse> {
    // No hand-built durability: no persisted turn/tool-call/history to resume from.
    // Intentional (instruction 5 correction). Failure is the finding.
    throw new Error(
      "No durable resume: SDK worker has no persisted turn state, tool-call log, or history after kill/restart. " +
      "Hand-built durability was removed per instruction 5."
    );
  }
}


