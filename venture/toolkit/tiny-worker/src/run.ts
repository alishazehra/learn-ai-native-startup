// One real run of the tiny worker on a local Ollama model.
// No API key or paid provider is needed; the local model costs $0.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createOllamaModel } from "./ollama-client.js";
import { DEFAULT_MODEL, runWorker } from "./worker.js";
import type { ModelClient, ModelTurn } from "./worker.js";

const projectDir = fileURLToPath(new URL("..", import.meta.url));
const tracePath = path.join(projectDir, "trace.json");
const fixturePath = path.join(projectDir, "fixtures", "recorded-run.json");

const TASK =
  "Suggest a category for the bank line 'METRO FLOUR SUPPLY 4,250.00 DR' and say why";
const OLLAMA_BASE_URL =
  process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1";

async function main() {
  // No .env is read here: this local run needs no API key at all.
  const model = process.env.OLLAMA_MODEL ?? DEFAULT_MODEL;
  const liveModel = createOllamaModel(model, OLLAMA_BASE_URL);

  // Keep each real model turn exactly as it came back, so a successful run can
  // become the recorded fixture that the no-key tests replay.
  const responses: ModelTurn[] = [];
  const callModel: ModelClient = async (request) => {
    const turn = await liveModel(request);
    responses.push(turn);
    return turn;
  };

  try {
    const result = await runWorker({
      task: TASK,
      model,
      callModel,
      tracePath,
    });

    const usedLookup = result.toolCalls.some(
      (call) => call.name === "lookupCategories",
    );
    if (result.stopReason === "model_answer" && usedLookup) {
      const fixture = {
        note: `Model answers recorded from one real local Ollama run (${model}) on ${new Date().toISOString()}. Replayed by tests with no key, no network and $0 cost.`,
        model,
        responses,
      };
      await writeFile(fixturePath, `${JSON.stringify(fixture, null, 2)}\n`, "utf8");
    }

    console.log(`Model: ${model} (local Ollama at ${OLLAMA_BASE_URL})`);
    console.log(`Stop reason: ${result.stopReason}`);
    console.log(`Answer: ${result.answer ?? "(no answer)"}`);
    console.log(
      `Calls: ${result.calls.length}; tool calls: ${result.toolCalls.length}; total cost: $${result.totalCostUsd.toFixed(6)}`,
    );
    if (usedLookup && result.stopReason === "model_answer") {
      console.log(`Recorded fixture written to ${fixturePath}`);
    } else {
      console.log(
        "The model did not complete the task with lookupCategories, so the recorded fixture was left unchanged.",
      );
    }
    console.log(`Trace written to ${tracePath}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Run failed: ${message}`);
    console.error("A trace was written to trace.json.");
    process.exitCode = 1;
  }
}

await main();
