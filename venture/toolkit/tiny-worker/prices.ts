// Prices for the models compared in this step.
// Date checked: 2026-12-28.
// Source (Alibaba Qwen / Model Studio pricing page): https://www.alibabacloud.com/help/en/model-studio/models
//
// Both models run locally through Ollama on this computer, so the actual cost
// of every run in this step is $0. No paid API and no API key were used.
//
// "No official hosted price found" for a per-token API rate that maps directly
// to these exact local Ollama model tags on this date; the Alibaba Model Studio
// page above lists hosted Qwen prices but not these specific local-tag SKUs in
// the same form. Hosted pricing is therefore not claimed here. Local cost = $0.

export type ModelPrice = {
  model: string;
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  currency: "USD";
  actualCostNote: string;
  source: string;
  dateChecked: string;
};

export const LOCAL_NO_OFFICIAL_HOSTED_PRICE_FOUND: Omit<ModelPrice, "model"> = {
  inputPerMillionUsd: 0,
  outputPerMillionUsd: 0,
  currency: "USD",
  actualCostNote:
    "Ran locally via Ollama. Actual cost $0. No official hosted price found for this exact local model tag on 2026-12-28.",
  source: "https://www.alibabacloud.com/help/en/model-studio/models",
  dateChecked: "2026-12-28",
};

export const PRICES: Record<string, ModelPrice> = {
  "qwen2.5:3b": {
    model: "qwen2.5:3b",
    ...LOCAL_NO_OFFICIAL_HOSTED_PRICE_FOUND,
  },
  "qwen2.5:1.5b": {
    model: "qwen2.5:1.5b",
    ...LOCAL_NO_OFFICIAL_HOSTED_PRICE_FOUND,
  },
};

export function getPrice(model: string): ModelPrice {
  return (
    PRICES[model] ?? {
      model,
      ...LOCAL_NO_OFFICIAL_HOSTED_PRICE_FOUND,
      actualCostNote:
        "Ran locally via Ollama. Actual cost $0. No official hosted price found for this exact local model tag on 2026-12-28.",
    }
  );
}

export function costUsdForTokens(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const p = getPrice(model);
  return (
    (inputTokens * p.inputPerMillionUsd + outputTokens * p.outputPerMillionUsd) /
    1_000_000
  );
}
