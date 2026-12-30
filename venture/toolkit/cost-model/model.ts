/**
 * Step 13 cost model for Ledger Desk.
 * One job = one month of books closed for one small shop.
 *
 * Every number is labelled: measured, quoted, or guessed.
 * Prices/costs are in PKR (Rs). Date read: 2026-12-29.
 */

export type WorkKind = {
  name: string;
  itemsPerJob: number; // guessed
  tokensInPerItem: number; // measured (categorizing) or guessed
  tokensOutPerItem: number; // measured (categorizing) or guessed
  model: string;
  label: string;
};

export type CostInputs = {
  workKinds: WorkKind[];
  runtimeCostRsPerJob: number; // guessed
  reviewMinutesPerJob: number; // guessed planning estimate
  reviewerHourlyCostRs: number; // guessed assumed cost
  modelCostRsPerToken: number; // estimate (local observed $0 in Step 6; treated as estimate per Step 18 instruction)
  pricePerJobRs: number; // proposed/quoted anchor
  labels: {
    priceDateRead: string;
    modelCostSource: string;
    tokenSource: string;
    runtimeSource: string;
    reviewMinutesSource: string;
    reviewerHourlyCostSource: string;
  };
};

export type JobCostResult = {
  modelCostRs: number;
  runtimeCostRs: number;
  reviewCostRs: number;
  totalCostRs: number;
  totalTokensIn: number;
  totalTokensOut: number;
};

export type ContributionResult = JobCostResult & {
  pricePerJobRs: number;
  contributionRs: number;
};

export const defaultInputs: CostInputs = {
  workKinds: [
    {
      name: "Categorizing transactions",
      itemsPerJob: 300, // guessed
      tokensInPerItem: 769, // measured (Step 6 eval avg prompt tokens/case, 2026-12-28)
      tokensOutPerItem: 111, // measured (Step 6 eval avg completion tokens/case, 2026-12-28)
      model: "qwen2.5:3b (local Ollama)",
      label:
        "items guessed; tokens measured from Step 6 eval report averages (769 in / 111 out per case)",
    },
    {
      name: "Matching bank lines",
      itemsPerJob: 100, // guessed
      tokensInPerItem: 800, // guessed
      tokensOutPerItem: 120, // guessed
      model: "qwen2.5:3b (local Ollama)",
      label: "items guessed; tokens guessed",
    },
    {
      name: "Chasing exceptions",
      itemsPerJob: 20, // guessed
      tokensInPerItem: 800, // guessed
      tokensOutPerItem: 120, // guessed
      model: "qwen2.5:3b (local Ollama)",
      label: "items guessed; tokens guessed",
    },
    {
      name: "Preparing month reports",
      itemsPerJob: 4, // guessed
      tokensInPerItem: 1200, // guessed
      tokensOutPerItem: 300, // guessed
      model: "qwen2.5:3b (local Ollama)",
      label: "items guessed; tokens guessed",
    },
  ],
  runtimeCostRsPerJob: 100, // guessed
  reviewMinutesPerJob: 60, // guessed planning estimate, not verified
  reviewerHourlyCostRs: 1500, // guessed assumed cost, not verified market data
  modelCostRsPerToken: 0, // measured local: qwen2.5:3b on Ollama, Step 6 actual cost $0.000000
  pricePerJobRs: 5000, // proposed by founder; quoted anchors INT-01 5000, INT-02 4000, INT-04 3000, INT-05 6000, INT-06 7000; INT-03 paid nobody
  labels: {
    priceDateRead: "2026-12-29",
    modelCostSource:
      "measured local (Step 6 eval-report.md): qwen2.5:3b on Ollama, $0.000000 actual cost per case/job; Rs 0/token",
    tokenSource:
      "categorizing tokens measured from Step 6 eval-report.md averages (13191 tokens / 15 cases total; ~769 in / 111 out per case). Other kinds guessed.",
    runtimeSource: "guessed (Rs 100 per job planning estimate)",
    reviewMinutesSource: "guessed (60 minutes per shop per month planning estimate, not verified)",
    reviewerHourlyCostSource: "guessed (Rs 1,500/hour assumed cost, not verified market data)",
  },
};

export function calculateJobCost(inputs: CostInputs): JobCostResult {
  const totalTokensIn = inputs.workKinds.reduce(
    (sum, k) => sum + k.itemsPerJob * k.tokensInPerItem,
    0,
  );
  const totalTokensOut = inputs.workKinds.reduce(
    (sum, k) => sum + k.itemsPerJob * k.tokensOutPerItem,
    0,
  );

  const modelCostRs = (totalTokensIn + totalTokensOut) * inputs.modelCostRsPerToken;
  const runtimeCostRs = inputs.runtimeCostRsPerJob;
  const reviewCostRs = (inputs.reviewMinutesPerJob / 60) * inputs.reviewerHourlyCostRs;
  const totalCostRs = modelCostRs + runtimeCostRs + reviewCostRs;

  return {
    modelCostRs,
    runtimeCostRs,
    reviewCostRs,
    totalCostRs,
    totalTokensIn,
    totalTokensOut,
  };
}

export function calculateContribution(inputs: CostInputs): ContributionResult {
  const cost = calculateJobCost(inputs);
  return {
    ...cost,
    pricePerJobRs: inputs.pricePerJobRs,
    contributionRs: inputs.pricePerJobRs - cost.totalCostRs,
  };
}
