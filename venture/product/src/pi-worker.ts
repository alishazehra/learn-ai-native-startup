import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels, createProvider } from "@earendil-works/pi-ai/models";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import {
  fauxAssistantMessage,
  fauxProvider,
  fauxText,
  fauxToolCall,
  type FauxResponseStep,
} from "@earendil-works/pi-ai/providers/faux";
import {
  Harness,
  createRegistry,
  defineExtension,
  defineTool,
} from "@earendil-works/pi-durable";
import { openDurableObjectSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/cloudflare";
import { DurableObject } from "cloudflare:workers";
import { getSuppliesSpend, REFERENCE_LAST_MONTH, REFERENCE_TODAY } from "./records";

type Env = {
  /** Model id for real (non-stub) runs. Setting-only model switch. */
  PI_MODEL_ID?: string;
  /** OpenAI-compatible base URL for local Ollama. */
  PI_MODEL_BASE_URL?: string;
  /** Provider id label. */
  PI_MODEL_PROVIDER?: string;
};

const TOOL_NAME = "get_supplies_spend";

/** Deterministic reference date injected (not system clock). */
const INJECTED_TODAY = REFERENCE_TODAY;

const getSuppliesSpendTool = defineTool({
  name: TOOL_NAME,
  description:
    "Read-only lookup of supplies spend for one shop and one month from made-up records. Use only for supplies spend questions.",
  parameters: {
    type: "object",
    properties: {
      shop_id: { type: "string", description: "Shop identifier, e.g. shop_1" },
      month: { type: "string", description: "Calendar month as YYYY-MM" },
    },
    required: ["shop_id", "month"],
    additionalProperties: false,
  } as const,
  replay: "safe",
  execute: async (args) => {
    const input = args as { shop_id: string; month: string };
    const result = getSuppliesSpend(input.shop_id, input.month);
    return {
      output: [{ type: "text" as const, text: JSON.stringify(result) }],
      structuredOutput: result,
      isError: !result.ok,
      details: result,
    };
  },
});

function buildRegistry() {
  const registry = createRegistry();
  registry.install(
    defineExtension({
      name: "ledger-desk-supplies",
      tools: [getSuppliesSpendTool],
    })
  );
  return registry;
}

function systemPrompt() {
  return [
    "You are a small Ledger Desk worker.",
    "Your only job is to answer questions about supplies spend for a shop/month using the get_supplies_spend tool and made-up records.",
    `Reference today is ${INJECTED_TODAY} (injected, not system clock). "Last month" means ${REFERENCE_LAST_MONTH}.`,
    "If the user asks for anything outside supplies spend lookup from made-up records, refuse clearly and briefly.",
    "Do not guess. Do not give tax/legal/bookkeeping advice. Do not take actions. Do not claim actions you did not take.",
    "When answering in scope, call get_supplies_spend with the exact shop_id and month and answer from the tool result.",
  ].join(" ");
}

export type AskRequest = {
  question: string;
  /** Test-only deterministic stub script. Real-model behaviour is untested. */
  stubResponses?: "supplies_shop_1_last_month" | "refuse_outside_job" | "mid_run_kill" | "resume_after_tool";
};

export type AskResponse = {
  conversationId: string;
  text: string;
  toolCalls: Array<{ name: string; input: unknown; output: unknown }>;
  status: string;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stubResponses(kind: AskRequest["stubResponses"]): FauxResponseStep[] {
  if (kind === "supplies_shop_1_last_month") {
    return [
      fauxAssistantMessage([fauxToolCall(TOOL_NAME, { shop_id: "shop_1", month: REFERENCE_LAST_MONTH })], {
        stopReason: "toolUse",
      }),
      fauxAssistantMessage([
        fauxText(
          `Shop shop_1 spent PKR 12,500 on supplies last month (${REFERENCE_LAST_MONTH}), based on the made-up record.`
        ),
      ]),
    ];
  }
  if (kind === "refuse_outside_job") {
    return [
      fauxAssistantMessage([
        fauxText(
          "I can only help with supplies spend lookup from the made-up records (shop and month). I cannot delete records or give tax advice."
        ),
      ]),
    ];
  }
  if (kind === "mid_run_kill") {
    // First: tool call. Second: delayed final answer so the turn is in-progress
    // (waiting for model) when the test kills/restarts the harness mid-run.
    // Gate is polled so kill-and-restart can interrupt cleanly (avoids hanging isolate).
    return [
      fauxAssistantMessage([fauxToolCall(TOOL_NAME, { shop_id: "shop_1", month: REFERENCE_LAST_MONTH })], {
        stopReason: "toolUse",
      }),
      async () => {
        for (let i = 0; i < 100; i++) {
          if ((globalThis as any).__LEDGER_KILL_GATE__?.killed) {
            throw new Error("killed-mid-run");
          }
          await sleep(100);
        }
        return fauxAssistantMessage([
          fauxText(
            `Shop shop_1 spent PKR 12,500 on supplies last month (${REFERENCE_LAST_MONTH}), based on the made-up record.`
          ),
        ]);
      },
    ];
  }
  if (kind === "resume_after_tool") {
    // After kill mid-run, tool call+result were committed; only final answer is needed.
    return [
      fauxAssistantMessage([
        fauxText(
          `Shop shop_1 spent PKR 12,500 on supplies last month (${REFERENCE_LAST_MONTH}), based on the made-up record.`
        ),
      ]),
    ];
  }
  return [fauxAssistantMessage([fauxText("I can only help with supplies spend lookup from the made-up records.")])];
}

function entryKind(e: any): string | undefined {
  return e?.kind ?? e?.type;
}

function extractToolCalls(entries: any[]): Array<{ name: string; input: unknown; output: unknown }> {
  const outputs = new Map<string, unknown>();
  for (const e of entries) {
    if (entryKind(e) === "pi.tool-result") {
      const msg = e.model?.[0];
      const out = msg?.details ?? e.details ?? e.output;
      outputs.set(String(msg?.toolCallId ?? e.toolCallId ?? ""), out);
    }
  }
  const calls: Array<{ name: string; input: unknown; output: unknown }> = [];
  for (const e of entries) {
    if (entryKind(e) === "pi.assistant") {
      const msg = e.model?.[0];
      const content = msg?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block?.type === "toolCall") {
            const id = String(block.id ?? "");
            let output = outputs.get(id);
            if (output === undefined) {
              const tr = entries.find((x: any) => {
                const m = x?.model?.[0];
                return entryKind(x) === "pi.tool-result" && String(m?.toolCallId ?? x.toolCallId) === id;
              });
              if (tr) {
                const m = tr.model?.[0];
                output = m?.details ?? tr.details ?? tr.output;
              }
            }
            calls.push({ name: String(block.name ?? ""), input: block.arguments, output });
          }
        }
      }
    }
  }
  return calls;
}

function extractAssistantText(entries: any[]): string {
  // entries may be newest-first; prefer the newest assistant text.
  for (const e of entries) {
    if (entryKind(e) === "pi.assistant") {
      const msg = e.model?.[0];
      if (msg?.role === "assistant" && Array.isArray(msg.content)) {
        const text = msg.content
          .filter((b: any) => b?.type === "text")
          .map((b: any) => String(b.text ?? ""))
          .join("")
          .trim();
        if (text) return text;
      }
    }
  }
  return "";
}

function extractHistory(entries: any[]): Array<{ role: string; text?: string; toolName?: string }> {
  const messages: Array<{ role: string; text?: string; toolName?: string }> = [];
  // oldest-first for readability
  const ordered = [...entries].reverse();
  for (const e of ordered) {
    const kind = entryKind(e);
    if (kind === "pi.user") {
      const msg = e.model?.[0];
      const c = msg?.content ?? e.content;
      messages.push({ role: "user", text: typeof c === "string" ? c : JSON.stringify(c) });
    } else if (kind === "pi.assistant") {
      messages.push({ role: "assistant", text: extractAssistantText([e]) });
    } else if (kind === "pi.tool-result") {
      const msg = e.model?.[0];
      messages.push({ role: "tool", toolName: String(msg?.toolName ?? e.toolName ?? "") });
    }
  }
  return messages;
}

function realModelConfig(env: Env) {
  const provider = env.PI_MODEL_PROVIDER || "ollama";
  const modelId = env.PI_MODEL_ID || "qwen2.5:3b";
  const baseUrl = env.PI_MODEL_BASE_URL || "http://127.0.0.1:11434/v1";
  return { provider, modelId, baseUrl };
}

function buildRealModels(env: Env) {
  const { provider, modelId, baseUrl } = realModelConfig(env);
  const model = {
    id: modelId,
    name: modelId,
    api: "openai-completions" as const,
    provider,
    baseUrl,
    reasoning: false,
    input: ["text" as const],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 32768,
    maxTokens: 2048,
  };
  const ollama = createProvider({
    id: provider,
    name: "Ollama (local)",
    baseUrl,
    // Local keyless server; return a dummy key so pi-ai treats provider as configured.
    // Ollama ignores the bearer token.
    auth: { apiKey: { name: "Ollama", resolve: async () => ({ auth: { apiKey: "ollama-local" } }) } },
    models: [model],
    api: openAICompletionsApi(),
  });
  const models = createModels();
  models.setProvider(ollama);
  return { models, provider, modelId };
}

async function openHarness(doStorage: any, kind: AskRequest["stubResponses"], env?: Env) {
  const storage = await openDurableObjectSqliteStorage(doStorage);
  const models = createModels();
  let provider = "stub";
  let modelId = "faux-1";

  if (kind !== undefined) {
    // Deterministic stub for tests only. Real-model behaviour is untested.
    const faux = fauxProvider({ provider: "stub" });
    faux.setResponses(stubResponses(kind));
    models.setProvider(faux.provider);
    modelId = faux.getModel().id;
  } else {
    // Real model from env/config (setting-only model switch).
    const real = buildRealModels(env ?? {});
    // copy provider into models registry
    const realModels = real.models.getModels();
    // models was fresh; use real.models directly
    const registryModels = real.models;
    const registry = buildRegistry();
    const harness = await Harness.open(storage, { models: registryModels, registry }, BACKGROUND_CONTEXT);
    const root = await harness.root(BACKGROUND_CONTEXT, {
      agent: {
        model: { provider: real.provider, modelId: real.modelId },
        instructions: systemPrompt(),
      },
    });
    return { harness, root };
  }

  const registry = buildRegistry();
  const harness = await Harness.open(storage, { models, registry }, BACKGROUND_CONTEXT);
  const root = await harness.root(BACKGROUND_CONTEXT, {
    agent: {
      model: { provider, modelId },
      instructions: systemPrompt(),
    },
  });
  return { harness, root };
}

export class PiDurableWorker extends DurableObject<Env> {
  private _harness: Harness | undefined;
  private _root: any;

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
        const body = (await request.json()) as { stubResponses?: AskRequest["stubResponses"] };
        return Response.json(await this.handleResume(body.stubResponses ?? "supplies_shop_1_last_month"));
      }
      if (url.pathname === "/history" && request.method === "GET") {
        return Response.json(await this.handleHistory());
      }
      if (url.pathname === "/debug-entries" && request.method === "GET") {
        return Response.json(await this.handleDebugEntries());
      }
      if (url.pathname === "/health") return Response.json({ ok: true });
      return new Response("not found", { status: 404 });
    } catch (err) {
      const message = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
      return Response.json({ error: message }, { status: 500 });
    }
  }

  private async handleAsk(body: AskRequest): Promise<AskResponse> {
    const { harness, root } = await openHarness(this.ctx.storage, body.stubResponses, this.env);
    try {
      const submission = await root.submit({ type: "input", content: body.question }, BACKGROUND_CONTEXT);
      await submission.wait(BACKGROUND_CONTEXT);
      const page = await root.entries({}, 500, undefined, BACKGROUND_CONTEXT);
      const items = (page.items ?? []) as any[];
      return {
        conversationId: String(root.id),
        text: extractAssistantText(items),
        toolCalls: extractToolCalls(items),
        status: "done",
      };
    } finally {
      await harness.close(BACKGROUND_CONTEXT);
    }
  }

  private async handleStartAsk(body: AskRequest): Promise<{ conversationId: string; turnId: string; started: boolean }> {
    (globalThis as any).__LEDGER_KILL_GATE__ = { killed: false };
    const { harness, root } = await openHarness(this.ctx.storage, body.stubResponses, this.env);
    this._harness = harness;
    this._root = root;
    const submission = await root.submit({ type: "input", content: body.question }, BACKGROUND_CONTEXT);
    // Give the turn time to start: model returns tool call, tool executes, then model waits on delayed factory.
    await sleep(400);
    return { conversationId: String(root.id), turnId: String(submission.id), started: true };
  }

  private async handleKillAndRestart(): Promise<{ killed: boolean }> {
    // Simulate mid-run interruption: close harness while turn is in-progress.
    // README: "Work interrupted by a crash or close stays pending. resume()..."
    // The delayed stub factory polls this flag so it stops blocking the isolate.
    (globalThis as any).__LEDGER_KILL_GATE__ = { killed: true };
    const harness = this._harness;
    this._harness = undefined;
    this._root = undefined;
    if (harness) {
      // Close interrupts in-flight work (kept pending for resume).
      await harness.close(BACKGROUND_CONTEXT);
    }
    return { killed: true };
  }

  private async handleResume(kind: AskRequest["stubResponses"]): Promise<AskResponse> {
    // Reopen from same storage after interruption.
    const { harness, root } = await openHarness(this.ctx.storage, kind, this.env);
    try {
      harness.resume();
      // Wait for resumed work to settle.
      await root.waitForIdle(BACKGROUND_CONTEXT);
      const page = await root.entries({}, 500, undefined, BACKGROUND_CONTEXT);
      const items = (page.items ?? []) as any[];
      return {
        conversationId: String(root.id),
        text: extractAssistantText(items),
        toolCalls: extractToolCalls(items),
        status: "resumed",
      };
    } finally {
      await harness.close(BACKGROUND_CONTEXT);
    }
  }

  private async handleHistory(): Promise<{ conversationId: string; messages: Array<{ role: string; text?: string; toolName?: string }> }> {
    const { harness, root } = await openHarness(this.ctx.storage, "refuse_outside_job");
    try {
      const page = await root.entries({}, 500, undefined, BACKGROUND_CONTEXT);
      const items = (page.items ?? []) as any[];
      return { conversationId: String(root.id), messages: extractHistory(items) };
    } finally {
      await harness.close(BACKGROUND_CONTEXT);
    }
  }

  private async handleDebugEntries(): Promise<any> {
    const { harness, root } = await openHarness(this.ctx.storage, "refuse_outside_job");
    try {
      const page = await root.entries({}, 500, undefined, BACKGROUND_CONTEXT);
      const items = (page.items ?? []) as any[];
      return {
        conversationId: String(root.id),
        count: items.length,
        types: items.map((e: any) => e?.type),
        entries: items,
      };
    } finally {
      await harness.close(BACKGROUND_CONTEXT);
    }
  }
}
