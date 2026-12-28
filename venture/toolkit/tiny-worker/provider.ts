import path from "node:path";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import { createOllamaModel } from "./src/ollama-client.js";
import { runWorker } from "./src/worker.js";
import { getPrice, costUsdForTokens } from "./prices.js";

type ProviderOptions = {
  id?: string;
  config?: {
    model?: string;
    baseUrl?: string;
  };
};

type CallApiContext = {
  vars?: Record<string, unknown>;
};

export default class TinyWorkerProvider {
  private model: string;
  private baseUrl: string;
  private providerId: string;

  constructor(options: ProviderOptions = {}) {
    this.model = options.config?.model ?? "qwen2.5:3b";
    this.baseUrl = options.config?.baseUrl ?? "http://localhost:11434/v1";
    this.providerId = options.id ?? `tiny-worker:${this.model}`;
  }

  id() {
    return this.providerId;
  }

  async callApi(prompt: string, context?: CallApiContext) {
    const model = this.model;
    const started = Date.now();
    const caseId =
      typeof context?.vars?.id === "string" ? context.vars.id : "case";
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "ledger-desk-eval-"));
    const safeModel = model.replace(/[^a-z0-9]+/gi, "-");
    const tracePath = path.join(tempDir, `${caseId}-${safeModel}.json`);

    const callModel = createOllamaModel(model, this.baseUrl);

    try {
      const result = await runWorker({
        task: prompt,
        model,
        callModel,
        tracePath,
      });

      const latencyMs = Date.now() - started;
      const totalInputTokens = result.calls.reduce(
        (sum, c) => sum + c.inputTokens,
        0,
      );
      const totalOutputTokens = result.calls.reduce(
        (sum, c) => sum + c.outputTokens,
        0,
      );
      const totalTokens = totalInputTokens + totalOutputTokens;
      const costUsd = costUsdForTokens(model, totalInputTokens, totalOutputTokens);
      const price = getPrice(model);

      return {
        output: result.answer ?? "",
        tokenUsage: {
          total: totalTokens,
          prompt: totalInputTokens,
          completion: totalOutputTokens,
        },
        cost: costUsd,
        latencyMs,
        metadata: {
          model,
          caseId,
          stopReason: result.stopReason,
          calls: result.calls.length,
          totalInputTokens,
          totalOutputTokens,
          totalTokens,
          costUsd,
          latencyMs,
          costNote: price.actualCostNote,
          priceSource: price.source,
          priceDateChecked: price.dateChecked,
          toolCalls: result.toolCalls.map((c) => ({ name: c.name, input: c.input })),
          tracePath,
        },
      };
    } catch (error) {
      const latencyMs = Date.now() - started;
      const message = error instanceof Error ? error.message : String(error);
      return {
        error: `Worker error (${model}): ${message}`,
        output: "",
        latencyMs,
        metadata: { model, caseId, error: message, latencyMs },
      };
    }
  }
}
