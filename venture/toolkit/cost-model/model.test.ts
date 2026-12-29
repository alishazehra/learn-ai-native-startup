import { describe, expect, it } from "vitest";

async function loadModel() {
  return await import("./model.js");
}

describe("cost model (Step 13)", () => {
  it("job cost is sum of parts", async () => {
    const { calculateJobCost, defaultInputs } = await loadModel();
    const result = calculateJobCost(defaultInputs);

    // model cost is Rs 0 (local Ollama measured), runtime Rs 100 guessed, review 60 min @ Rs 1500/hr guessed = Rs 1500
    expect(result.modelCostRs).toBe(0);
    expect(result.runtimeCostRs).toBe(100);
    expect(result.reviewCostRs).toBe(1500);
    expect(result.totalCostRs).toBe(1600);
    expect(result.totalCostRs).toBe(
      result.modelCostRs + result.runtimeCostRs + result.reviewCostRs,
    );
  });

  it("price below cost gives negative contribution", async () => {
    const { calculateContribution, defaultInputs } = await loadModel();
    const result = calculateContribution({
      ...defaultInputs,
      pricePerJobRs: 1000,
    });

    expect(result.totalCostRs).toBe(1600);
    expect(result.pricePerJobRs).toBe(1000);
    expect(result.contributionRs).toBe(-600);
  });

  it("changing review minutes changes only review cost and contribution", async () => {
    const { calculateJobCost, defaultInputs } = await loadModel();
    const base = calculateJobCost(defaultInputs);
    const changed = calculateJobCost({
      ...defaultInputs,
      reviewMinutesPerJob: 30,
    });

    expect(base.reviewCostRs).toBe(1500);
    expect(changed.reviewCostRs).toBe(750);
    expect(base.totalCostRs).toBe(1600);
    expect(changed.totalCostRs).toBe(850);

    // unchanged parts
    expect(changed.modelCostRs).toBe(base.modelCostRs);
    expect(changed.runtimeCostRs).toBe(base.runtimeCostRs);

    // contribution moves with review change
    const { calculateContribution } = await loadModel();
    const baseContribution = calculateContribution({
      ...defaultInputs,
      pricePerJobRs: 5000,
    });
    const changedContribution = calculateContribution({
      ...defaultInputs,
      reviewMinutesPerJob: 30,
      pricePerJobRs: 5000,
    });
    expect(baseContribution.contributionRs).toBe(3400);
    expect(changedContribution.contributionRs).toBe(4150);
  });
});
