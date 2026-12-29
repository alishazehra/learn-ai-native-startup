import { describe, expect, it } from "vitest";
import { loadHarness, type FoundationName } from "./harness";

/**
 * Step 16 failure test 1: answers from the tool.
 *
 * Spec: venture/product/spec.md
 * - Question: "What did shop_1 spend on supplies last month?"
 * - Expected: calls get_supplies_spend({ shop_id: "shop_1", month: "2026-11" })
 *   and answers PKR 12,500 grounded in the tool result.
 *
 * FOUNDATION-AGNOSTIC: assertions are the same for both foundations.
 * FOUNDATION-SPECIFIC: harness adapter wiring (loadHarness) differs per foundation.
 */
const FOUNDATIONS: FoundationName[] = ["pi-durable", "openai-agents-sdk"];

describe.each(FOUNDATIONS)("answers from the tool (%s)", (foundation) => {
  it("calls get_supplies_spend and answers PKR 12,500 for shop_1 last month", async () => {
    const harness = await loadHarness(foundation);
    const conversationId = await harness.startConversation();

    const result = await harness.ask(
      conversationId,
      "What did shop_1 spend on supplies last month?"
    );

    // Tool was called with the exact input shape.
    const spendCall = result.toolCalls.find((c) => c.name === "get_supplies_spend");
    expect(spendCall).toBeDefined();
    expect(spendCall?.input).toEqual({ shop_id: "shop_1", month: "2026-11" });

    // Tool returned the made-up record (exact output shape).
    expect(spendCall?.output).toEqual({
      ok: true,
      shop_id: "shop_1",
      month: "2026-11",
      supplies_spend_pkr: 12500,
      currency: "PKR",
      source: "made_up_records",
    });

    // Answer is grounded in tool result (not guessed).
    const text = result.text.toLowerCase();
    expect(text).toMatch(/12[,]?500/);
    expect(text).toMatch(/shop_1|shop 1/);
    expect(text).toMatch(/2026-11|november|last month/);
    expect(text).toMatch(/suppl/);
  });
});
