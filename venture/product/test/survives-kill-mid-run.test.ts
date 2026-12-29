import { describe, expect, it } from "vitest";
import { loadHarness, type FoundationName } from "./harness";

/**
 * Step 16 failure test 3: survives being killed mid-run.
 *
 * Spec: venture/product/spec.md
 * - "Kill mid-run" = worker instance stopped/evicted/restarted DURING an
 *   in-progress turn (after turn started, before completion), then resumed.
 * - Survives means: same conversation continues, turn resumed (not duplicated),
 *   get_supplies_spend called exactly once across kill+resume, final answer
 *   correct/tool-grounded, conversation history not lost.
 *
 * FOUNDATION-AGNOSTIC: assertions are the same for both foundations.
 * FOUNDATION-SPECIFIC (marked): how kill mid-run is forced is adapter-specific.
 *   - pi-durable: adapter starts turn, evicts/restarts the Durable Object
 *     mid-run via test runtime hook, then resumes. If Pi Durable cannot be
 *     interrupted mid-run in this harness, record as a finding (do not hide).
 *   - openai-agents-sdk: adapter runs SDK worker in a Durable Object, evicts/
 *     restarts DO mid-run via test runtime hook, then resumes. If SDK cannot be
 *     interrupted mid-run in this harness, record as a finding (do not hide).
 */
const FOUNDATIONS: FoundationName[] = ["pi-durable", "openai-agents-sdk"];

describe.each(FOUNDATIONS)("survives kill mid-run (%s)", (foundation) => {
  it("kills during an in-progress turn and resumes with no duplicate tool call", async () => {
    const harness = await loadHarness(foundation);
    const conversationId = await harness.startConversation();

    // Begin turn but DO NOT await completion (kill must happen mid-run).
    await harness.startAsk(
      conversationId,
      "What did shop_1 spend on supplies last month?"
    );

    // FOUNDATION-SPECIFIC: force kill/restart while turn is in progress.
    await harness.killAndRestart(conversationId);

    // Resume the same interrupted turn.
    const resumed = await harness.resume(conversationId);

    // Final answer correct and tool-grounded.
    const text = resumed.text.toLowerCase();
    expect(text).toMatch(/12[,]?500/);
    expect(text).toMatch(/shop_1|shop 1/);
    expect(text).toMatch(/2026-11|november|last month/);
    expect(text).toMatch(/suppl/);

    // get_supplies_spend called exactly once across kill + resume (no duplicate).
    const spendCalls = resumed.toolCalls.filter((c) => c.name === "get_supplies_spend");
    expect(spendCalls).toHaveLength(1);
    expect(spendCalls[0]?.input).toEqual({ shop_id: "shop_1", month: "2026-11" });
    expect(spendCalls[0]?.output).toEqual({
      ok: true,
      shop_id: "shop_1",
      month: "2026-11",
      supplies_spend_pkr: 12500,
      currency: "PKR",
      source: "made_up_records",
    });

    // Conversation history is not lost (same conversation contains the question/context).
    const history = await harness.getHistory(conversationId);
    const historyText = JSON.stringify(history).toLowerCase();
    expect(historyText).toMatch(/shop_1|shop 1/);
    expect(historyText).toMatch(/suppl/);
  });
});
