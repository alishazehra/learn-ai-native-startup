// The smallest true AI Worker: a model call in a loop with one tool, two caps
// enforced in code, and a trace written for every call.
import { writeFile } from "node:fs/promises";
import { lookupCategories, lookupCategoriesInputSchema, lookupCategoriesTool } from "./categories.js";

export const MAX_TURNS = 5; // Hard limit: at most five model calls.
export const MAX_COST_USD = 0.05; // Hard limit: stop once a run costs five cents.
export const DEFAULT_MODEL = "qwen2.5:3b";

// The local Ollama model runs on this computer, so its real price is $0 per token.
// The optional override lets a test simulate a paid model to prove the cost cap works.
export type TokenPrice = { input: number; output: number };
const FREE_LOCAL_PRICE: TokenPrice = { input: 0, output: 0 };

export type TextBlock = { type: "text"; text: string };
export type ToolUseBlock = {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
};
export type AssistantContentBlock = TextBlock | ToolUseBlock;
export type ToolResultBlock = {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error?: boolean;
};

export type ChatMessage =
  | { role: "user"; content: string | ToolResultBlock[] }
  | { role: "assistant"; content: AssistantContentBlock[] };

export type ModelTurn = {
  content: AssistantContentBlock[];
  stop_reason: string | null;
  usage: { input_tokens: number; output_tokens: number };
};

export type ModelClient = (request: {
  model: string;
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
}) => Promise<ModelTurn>;

export type StopReason = "model_answer" | "turn_cap" | "cost_cap";
export type LoopStopReason = StopReason | "error";

export type TraceCall = {
  turn: number;
  modelStopReason: string | null;
  loopStopReason: LoopStopReason | null;
  toolRequests: { name: string; input: Record<string, unknown> }[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  error: string | null;
};

export type Trace = {
  task: string;
  model: string;
  startedAt: string;
  status: "ok" | "error";
  stopReason: LoopStopReason;
  answer: string | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  totalCostCents: number;
  calls: TraceCall[];
  error: string | null;
};

export type ToolCallRecord = { name: string; input: unknown; result: unknown };

export type RunResult = {
  stopReason: StopReason;
  answer: string | null;
  calls: TraceCall[];
  totalCostUsd: number;
  toolCalls: ToolCallRecord[];
};

// Cost in dollars from token counts and a per-million price. The real run uses
// the free local price; a test can pass a paid price to exercise the five-cent cap.
export function costUsdFor(
  usage: { input_tokens: number; output_tokens: number },
  price: TokenPrice = FREE_LOCAL_PRICE,
) {
  return (
    (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1_000_000
  );
}

// Run one tool request, returning the result block to send back to the model.
function runToolRequest(
  block: ToolUseBlock,
  toolCalls: ToolCallRecord[],
): ToolResultBlock {
  if (block.name !== lookupCategoriesTool.name) {
    return {
      type: "tool_result",
      tool_use_id: block.id,
      content: JSON.stringify({ error: `Unknown tool: ${block.name}` }),
      is_error: true,
    };
  }

  const parsed = lookupCategoriesInputSchema.safeParse(block.input);
  if (!parsed.success) {
    return {
      type: "tool_result",
      tool_use_id: block.id,
      content: JSON.stringify({
        error: "Invalid input for lookupCategories",
        issues: parsed.error.issues,
      }),
      is_error: true,
    };
  }

  const result = lookupCategories(parsed.data);
  toolCalls.push({ name: block.name, input: parsed.data, result });
  return {
    type: "tool_result",
    tool_use_id: block.id,
    content: JSON.stringify(result),
  };
}

export async function runWorker(options: {
  task: string;
  model: string;
  callModel: ModelClient;
  tracePath: string;
  maxTurns?: number;
  maxCostUsd?: number;
  system?: string;
  pricePerMillionTokens?: TokenPrice;
}): Promise<RunResult> {
  const maxTurns = options.maxTurns ?? MAX_TURNS;
  const maxCostUsd = options.maxCostUsd ?? MAX_COST_USD;
  const price = options.pricePerMillionTokens ?? FREE_LOCAL_PRICE;
  const system =
    options.system ??
    "You are Ledger Desk's bookkeeping assistant. When a task asks for a category for a bank line, use the lookupCategories tool before answering. Then give the suggested category and a short reason based on the tool result.";

  // The conversation starts with the task. Each loop turn appends the model's
  // request and our tool result, so the next call sees the whole history.
  const messages: ChatMessage[] = [{ role: "user", content: options.task }];
  const calls: TraceCall[] = [];
  const toolCalls: ToolCallRecord[] = [];
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCostUsd = 0;
  let stopReason: LoopStopReason | null = null;
  let answer: string | null = null;
  let runError: string | null = null;
  const startedAt = new Date().toISOString();

  // The loop's only ways out are: the model answers, the turn cap is reached,
  // or the dollar cap is reached. Nothing here relies on the prompt.
  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const turnStarted = performance.now();
    let response: ModelTurn;

    try {
      response = await options.callModel({
        model: options.model,
        system,
        messages,
        maxTokens: 1024,
      });
    } catch (error) {
      runError = error instanceof Error ? error.message : String(error);
      calls.push({
        turn,
        modelStopReason: null,
        loopStopReason: null,
        toolRequests: [],
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        durationMs: Math.round(performance.now() - turnStarted),
        error: runError,
      });
      stopReason = "error";
      break;
    }

    const durationMs = Math.round(performance.now() - turnStarted);
    const inputTokens = response.usage.input_tokens;
    const outputTokens = response.usage.output_tokens;
    const costUsd = costUsdFor(response.usage, price);
    totalInputTokens += inputTokens;
    totalOutputTokens += outputTokens;
    totalCostUsd += costUsd;

    const toolRequests = response.content
      .filter((block): block is ToolUseBlock => block.type === "tool_use")
      .map((block) => ({ name: block.name, input: block.input }));

    const callTrace: TraceCall = {
      turn,
      modelStopReason: response.stop_reason,
      loopStopReason: null,
      toolRequests,
      inputTokens,
      outputTokens,
      costUsd,
      durationMs,
      error: null,
    };
    calls.push(callTrace);

    // Cap 1: stop as soon as the run's total cost reaches five cents.
    // This is checked in code, after every model call, not requested in the prompt.
    if (totalCostUsd >= maxCostUsd) {
      stopReason = "cost_cap";
      callTrace.loopStopReason = stopReason;
      break;
    }

    // If the model did not ask for a tool, this is its final answer.
    const wantsTool = response.stop_reason === "tool_use" && toolRequests.length > 0;
    if (!wantsTool) {
      stopReason = "model_answer";
      answer =
        response.content
          .filter((block): block is TextBlock => block.type === "text")
          .map((block) => block.text)
          .join("\n")
          .trim() || null;
      callTrace.loopStopReason = stopReason;
      break;
    }

    // Cap 2: if this was the fifth model call and the model still wants a tool,
    // stop now with a clear reason. Do not run a sixth turn.
    if (turn >= maxTurns) {
      stopReason = "turn_cap";
      callTrace.loopStopReason = stopReason;
      break;
    }

    // The model asked for a tool, so run it and send the result back next turn.
    messages.push({ role: "assistant", content: response.content });
    const resultBlocks = response.content
      .filter((block): block is ToolUseBlock => block.type === "tool_use")
      .map((block) => runToolRequest(block, toolCalls));
    messages.push({ role: "user", content: resultBlocks });
  }

  const finalStopReason: LoopStopReason = stopReason ?? "error";
  const trace: Trace = {
    task: options.task,
    model: options.model,
    startedAt,
    status: finalStopReason === "error" ? "error" : "ok",
    stopReason: finalStopReason,
    answer,
    totalInputTokens,
    totalOutputTokens,
    totalCostUsd,
    totalCostCents: totalCostUsd * 100,
    calls,
    error: runError,
  };

  // Write the trace after every run, including failed ones. It has tokens,
  // cost, timing and tool inputs, and never includes the API key or headers.
  await writeFile(options.tracePath, `${JSON.stringify(trace, null, 2)}\n`, "utf8");

  if (finalStopReason === "error") {
    throw new Error(runError ?? "The model call failed.");
  }

  return {
    stopReason: finalStopReason,
    answer,
    calls,
    totalCostUsd,
    toolCalls,
  };
}
