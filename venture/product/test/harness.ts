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

/**
 * Load a harness for the named foundation.
 *
 * This intentionally fails until foundation adapters are implemented (Step 16
 * instructions 4+). That keeps these as failure tests before any worker code.
 */
export async function loadHarness(_foundation: FoundationName): Promise<WorkerHarness> {
  throw new Error(
    "Harness not implemented yet. Step 16 requires spec + failure tests before worker code."
  );
}
