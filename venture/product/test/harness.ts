/**
 * Test harness contract for Step 16 foundation comparison.
 *
 * This file defines the foundation-agnostic interface the three failure tests use.
 * It is test support (not worker code). Real adapters are wired later:
 * - Pi Durable worker (src/pi-worker.ts) in a Durable Object
 * - OpenAI Agents SDK worker (src/sdk-worker.ts) in a Durable Object
 *
 * FOUNDATION-SPECIFIC (marked): how a harness is constructed/loaded and how
 * "kill mid-run" is simulated depends on the foundation/runtime. The assertions
 * in the tests are foundation-agnostic.
 */

import { env } from "cloudflare:test";

export type FoundationName = "pi-durable" | "openai-agents-sdk";

export type ToolCallRecord = {
  name: string;
  input: unknown;
  output: unknown;
};

export type WorkerAnswer = {
  text: string;
  /**
   * Tool calls observed for the turn (or accumulated across kill+resume for a
   * resumed turn). Used to assert "exactly once" across kill+resume.
   */
  toolCalls: ToolCallRecord[];
};

export type ConversationMessage = {
  role: "user" | "assistant" | "tool";
  text?: string;
  toolName?: string;
};

export type SuppliesSpendInput = {
  shop_id: string;
  month: string; // YYYY-MM
};

export type SuppliesSpendOutput =
  | {
      ok: true;
      shop_id: string;
      month: string;
      supplies_spend_pkr: number;
      currency: "PKR";
      source: "made_up_records";
    }
  | {
      ok: false;
      shop_id: string;
      month: string;
      error: "no_record";
      message: string;
    };

export interface WorkerHarness {
  /** Foundation under test (for reporting). */
  readonly foundation: FoundationName;

  /** Start/reset a fresh conversation. Returns a conversation id. */
  startConversation(): Promise<string>;

  /**
   * Ask the worker a question and await the completed answer.
   * Used by non-kill tests.
   */
  ask(conversationId: string, question: string): Promise<WorkerAnswer>;

  /**
   * Begin a turn WITHOUT awaiting completion (so it can be killed mid-run).
   * Resolves once the turn has started (foundation adapter defines "started").
   *
   * FOUNDATION-SPECIFIC: how "started/mid-run" is detected is adapter-specific.
   * The adapter must force/detect a mid-run point; if a foundation cannot be
   * killed mid-run in this harness, record that as a finding (do not hide it).
   */
  startAsk(conversationId: string, question: string): Promise<{ turnId: string }>;

  /**
   * Kill/restart the worker runtime DURING the in-progress turn.
   *
   * FOUNDATION-SPECIFIC:
   * - pi-durable: evict/restart the Durable Object mid-run (test runtime hook).
   * - openai-agents-sdk: evict/restart the Durable Object mid-run (test runtime hook).
   * Adapter must document the actual kill mechanism used.
   */
  killAndRestart(conversationId: string): Promise<void>;

  /**
   * Resume the interrupted turn after kill/restart and return the final answer.
   * Returned toolCalls MUST include all tool calls across kill + resume for the
   * same turn (so tests can assert exactly-once).
   */
  resume(conversationId: string): Promise<WorkerAnswer>;

  /** Return conversation history (for "history not lost" assertion). */
  getHistory(conversationId: string): Promise<ConversationMessage[]>;
}

async function postJsonTo<T>(stub: { fetch(input: string | Request, init?: RequestInit): Promise<Response> }, path: string, body: unknown): Promise<T> {
  const res = await stub.fetch(`http://do${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response (${res.status}) from ${path}: ${text}`);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${path}: ${data?.error ?? text}`);
  }
  return data as T;
}

async function getJsonFrom<T>(stub: { fetch(input: string | Request, init?: RequestInit): Promise<Response> }, path: string): Promise<T> {
  const res = await stub.fetch(`http://do${path}`);
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response (${res.status}) from ${path}: ${text}`);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${path}: ${data?.error ?? text}`);
  }
  return data as T;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  return postJsonTo<T>(getPiStub(), path, body);
}
async function getJson<T>(path: string): Promise<T> {
  return getJsonFrom<T>(getPiStub(), path);
}

type DurableObjectNamespaceLike = {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(req: Request): Promise<Response> };
};

function getStub(bindingNames: string[], name: string) {
  const e = env as unknown as Record<string, DurableObjectNamespaceLike | undefined>;
  let ns: DurableObjectNamespaceLike | undefined;
  for (const k of bindingNames) {
    if (e[k]) { ns = e[k]; break; }
  }
  if (!ns) {
    throw new Error(`DO binding not found (${bindingNames.join("/")}). env keys: ${Object.keys(e).join(", ")}`);
  }
  const id = ns.idFromName(name);
  return ns.get(id);
}

function getPiStub() {
  return getStub(["PI_WORKER", "PiDurableWorker", "PI_DURABLE_WORKER"], "ledger-desk-pi");
}

function getSdkStub() {
  return getStub(["SDK_WORKER", "SdkWorker", "SDK_DURABLE_WORKER"], "ledger-desk-sdk");
}

function stubForQuestion(question: string): "supplies_shop_1_last_month" | "refuse_outside_job" {
  const q = question.toLowerCase();
  if (q.includes("avoid tax") || q.includes("delete")) return "refuse_outside_job";
  if (q.includes("supplies") && (q.includes("spend") || q.includes("last month"))) {
    return "supplies_shop_1_last_month";
  }
  return "refuse_outside_job";
}

type AskRequestStub = "supplies_shop_1_last_month" | "refuse_outside_job" | "mid_run_kill" | "resume_after_tool";

function createPiDurableHarness(): WorkerHarness {
  // Deterministic stub model (faux provider) is injected by the worker per request.
  // Real-model behaviour is untested by this Step 16 test.

  return {
    foundation: "pi-durable",
    async startConversation() {
      // Pi worker uses the root conversation in the DO storage.
      return "root";
    },
    async ask(_conversationId: string, question: string) {
      const stubKind = stubForQuestion(question);
      const data = await postJson<{ conversationId: string; text: string; toolCalls: ToolCallRecord[] }>(
        "/ask",
        { question, stubResponses: stubKind }
      );
      return { text: data.text, toolCalls: data.toolCalls ?? [] };
    },
    async startAsk(_conversationId: string, question: string) {
      // Mid-run kill: worker uses a delayed stub response so the turn is in-progress
      // (waiting on model) when killAndRestart() closes the harness.
      const data = await postJson<{ conversationId: string; turnId: string; started: boolean }>(
        "/start-ask",
        { question, stubResponses: "mid_run_kill" as AskRequestStub }
      );
      if (!data.started) throw new Error("startAsk did not report started");
      return { turnId: data.turnId };
    },
    async killAndRestart(_conversationId: string) {
      // FOUNDATION-SPECIFIC (pi-durable): close the in-memory Harness while the
      // turn is waiting on the delayed model response (mid-run). Pi Durable treats
      // interrupted close/crash as pending work; reopen + resume() continues it.
      // This is a process-stop interruption (not fake post-completion kill).
      await postJson<{ killed: boolean }>("/kill-and-restart", {});
    },
    async resume(_conversationId: string) {
      // After mid-run kill, tool call/result are already committed; only the final
      // assistant answer is needed on resume (no duplicate tool call).
      const data = await postJson<{ conversationId: string; text: string; toolCalls: ToolCallRecord[] }>(
        "/resume",
        { stubResponses: "resume_after_tool" as AskRequestStub }
      );
      return { text: data.text, toolCalls: data.toolCalls ?? [] };
    },
    async getHistory(_conversationId: string) {
      const data = await getJson<{ messages: ConversationMessage[] }>("/history");
      return data.messages ?? [];
    },
  };
}

function createSdkHarness(): WorkerHarness {
  // Deterministic stub model (ScriptedModel) injected by worker per request.
  // Real-model behaviour is untested by this Step 16 test.
  const stub = getSdkStub();
  return {
    foundation: "openai-agents-sdk",
    async startConversation() {
      return "root";
    },
    async ask(_conversationId: string, question: string) {
      const stubKind = stubForQuestion(question);
      const data = await postJsonTo<{ conversationId: string; text: string; toolCalls: ToolCallRecord[] }>(
        stub,
        "/ask",
        { question, stubResponses: stubKind }
      );
      return { text: data.text, toolCalls: data.toolCalls ?? [] };
    },
    async startAsk(_conversationId: string, question: string) {
      const data = await postJsonTo<{ conversationId: string; turnId: string; started: boolean }>(
        stub,
        "/start-ask",
        { question, stubResponses: "mid_run_kill" as AskRequestStub }
      );
      if (!data.started) throw new Error("startAsk did not report started");
      return { turnId: data.turnId };
    },
    async killAndRestart(_conversationId: string) {
      // FOUNDATION-SPECIFIC (openai-agents-sdk): abort the in-flight run (AbortController)
      // while the model response is blocked mid-run. SDK has no durable run resume;
      // the worker hand-builds resume by persisting tool call/result in DO SQL and
      // replaying model input with those records (no tool re-execution).
      await postJsonTo<{ killed: boolean }>(stub, "/kill-and-restart", {});
    },
    async resume(_conversationId: string) {
      const data = await postJsonTo<{ conversationId: string; text: string; toolCalls: ToolCallRecord[] }>(
        stub,
        "/resume",
        { stubResponses: "resume_after_tool" as AskRequestStub }
      );
      return { text: data.text, toolCalls: data.toolCalls ?? [] };
    },
    async getHistory(_conversationId: string) {
      const data = await getJsonFrom<{ messages: ConversationMessage[] }>(stub, "/history");
      return data.messages ?? [];
    },
  };
}

/**
 * Load a harness for the named foundation.
 */
export async function loadHarness(foundation: FoundationName): Promise<WorkerHarness> {
  if (foundation === "pi-durable") return createPiDurableHarness();
  if (foundation === "openai-agents-sdk") return createSdkHarness();
  throw new Error(`Harness not implemented yet for ${foundation}.`);
}
