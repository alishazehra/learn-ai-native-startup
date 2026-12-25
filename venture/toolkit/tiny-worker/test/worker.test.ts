import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_COST_USD, MAX_TURNS, runWorker } from "../src/worker.js";
import type { ModelClient, ModelTurn, Trace } from "../src/worker.js";

const projectDir = fileURLToPath(new URL("..", import.meta.url));
const fixturesDir = path.join(projectDir, "fixtures");
const TASK = "Suggest a category for the bank line 'METRO FLOUR SUPPLY 4,250.00 DR' and say why";
const BANK_LINE = "METRO FLOUR SUPPLY 4,250.00 DR";

type Fixture = { note: string; model: string; responses: ModelTurn[] };
type ModelRequest = Parameters<ModelClient>[0];

const tempDirs: string[] = [];

async function loadFixture(name: string): Promise<Fixture> {
  const raw = await readFile(path.join(fixturesDir, name), "utf8");
  return JSON.parse(raw) as Fixture;
}

async function makeTracePath() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ledger-desk-tiny-worker-"));
  tempDirs.push(dir);
  return path.join(dir, "trace.json");
}

// A fake model client that replays saved answers from a fixture.
// It takes no key and makes no network call.
function replayFixture(responses: ModelTurn[], seen: ModelRequest[]): ModelClient {
  let index = 0;
  return async (request) => {
    seen.push(request);
    const response = responses[Math.min(index, responses.length - 1)];
    if (!response) throw new Error("Fixture has no responses.");
    index += 1;
    return structuredClone(response);
  };
}

afterEach(async () => {
  const dirs = tempDirs.splice(0);
  await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("tiny worker loop (no key, no network)", () => {
  it("calls the tool once with the right input and stops on the model's answer", async () => {
    const fixture = await loadFixture("recorded-run.json");
    const tracePath = await makeTracePath();
    const seen: ModelRequest[] = [];

    const result = await runWorker({
      task: TASK,
      model: fixture.model,
      callModel: replayFixture(fixture.responses, seen),
      tracePath,
    });

    expect(result.stopReason).toBe("model_answer");
    expect(result.answer).toContain("Bakery Ingredients");
    expect(result.calls).toHaveLength(2);
    expect(seen).toHaveLength(2);

    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]?.name).toBe("lookupCategories");
    expect(result.toolCalls[0]?.input).toEqual({ bankLine: BANK_LINE });

    // The second model call must include the tool result sent back by our loop.
    expect(seen[1]?.messages).toHaveLength(3);
    expect(seen[1]?.messages[2]?.role).toBe("user");
    expect(JSON.stringify(seen[1]?.messages[2])).toContain("5100");

    const trace = JSON.parse(await readFile(tracePath, "utf8")) as Trace;
    expect(trace.stopReason).toBe("model_answer");
    expect(trace.calls).toHaveLength(2);
    expect(trace.calls[0]).toMatchObject({
      turn: 1,
      modelStopReason: "tool_use",
      loopStopReason: null,
      toolRequests: [{ name: "lookupCategories", input: { bankLine: BANK_LINE } }],
      inputTokens: 287,
      outputTokens: 36,
    });
    expect(trace.calls[1]).toMatchObject({
      turn: 2,
      modelStopReason: "stop",
      loopStopReason: "model_answer",
      toolRequests: [],
      inputTokens: 484,
      outputTokens: 68,
    });
    // Local Ollama runs cost $0, so every token count bills zero.
    expect(trace.totalCostUsd).toBe(0);
    expect(trace.totalCostCents).toBe(0);
    expect(trace.calls.every((call) => call.costUsd === 0)).toBe(true);
    expect(typeof trace.calls[0]?.durationMs).toBe("number");
    expect(JSON.stringify(trace)).not.toMatch(/Authorization|Bearer|apiKey/i);
  });

  it("stops at the five-turn cap with a clear reason when the model keeps asking for the tool", async () => {
    const fixture = await loadFixture("always-tool.json");
    const tracePath = await makeTracePath();
    const seen: ModelRequest[] = [];

    const result = await runWorker({
      task: TASK,
      model: fixture.model,
      callModel: replayFixture(fixture.responses, seen),
      tracePath,
    });

    expect(result.stopReason).toBe("turn_cap");
    expect(result.answer).toBeNull();
    expect(result.calls).toHaveLength(MAX_TURNS);
    expect(seen).toHaveLength(MAX_TURNS);
    expect(result.toolCalls).toHaveLength(MAX_TURNS - 1);
    expect(result.calls[MAX_TURNS - 1]?.loopStopReason).toBe("turn_cap");
    expect(result.calls[MAX_TURNS - 1]?.toolRequests).toHaveLength(1);

    const trace = JSON.parse(await readFile(tracePath, "utf8")) as Trace;
    expect(trace.stopReason).toBe("turn_cap");
    expect(trace.calls).toHaveLength(MAX_TURNS);
    expect(trace.calls.every((call) => call.modelStopReason === "tool_use")).toBe(true);
  });

  it("stops at the five-cent dollar cap on an expensive first call", async () => {
    const fixture = await loadFixture("expensive-call.json");
    const tracePath = await makeTracePath();
    const seen: ModelRequest[] = [];

    const result = await runWorker({
      task: TASK,
      model: fixture.model,
      callModel: replayFixture(fixture.responses, seen),
      tracePath,
      // Test-only synthetic paid price: the real local model costs $0, so this
      // proves the five-cent cap still works in code if a paid model is used.
      pricePerMillionTokens: { input: 3, output: 15 },
    });

    expect(result.stopReason).toBe("cost_cap");
    expect(result.answer).toBeNull();
    expect(result.calls).toHaveLength(1);
    expect(seen).toHaveLength(1);
    expect(result.toolCalls).toHaveLength(0);
    expect(result.totalCostUsd).toBeGreaterThanOrEqual(MAX_COST_USD);
    expect(result.calls[0]?.loopStopReason).toBe("cost_cap");
    expect(result.calls[0]?.costUsd).toBeCloseTo(0.081, 6);

    const trace = JSON.parse(await readFile(tracePath, "utf8")) as Trace;
    expect(trace.stopReason).toBe("cost_cap");
    expect(trace.calls).toHaveLength(1);
    expect(trace.totalCostUsd).toBeCloseTo(0.081, 6);
  });
});
