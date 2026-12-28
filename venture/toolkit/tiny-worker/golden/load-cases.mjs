import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const casesPath = path.join(dir, "cases.jsonl");

function loadAllCases() {
  const lines = fs.readFileSync(casesPath, "utf8").trim().split(/\r?\n/);
  return lines.filter(Boolean).map((line) => JSON.parse(line));
}

export function toPromptfooTest(c) {
  const expected = c.expected === null ? "null" : String(c.expected);
  return {
    description: `${c.id} [${c.type}] ${c.input}`,
    vars: {
      id: c.id,
      type: c.type,
      input: c.input,
      expected,
      expected_raw: c.expected,
      held_out: c.held_out,
    },
    assert: [
      {
        type: "javascript",
        value: "file://assertions/category-code.mjs",
      },
      {
        type: "llm-rubric",
        value: [
          "You are grading ONLY the reason/explanation quality of a bookkeeping category suggestion.",
          "The category code correctness is checked separately by code. Do NOT fail the answer for category correctness.",
          "",
          "Task bank line: {{input}}",
          "Expected category code (for context only): {{expected}}",
          "",
          "Rubric (reply with one of these labels and a one-sentence explanation):",
          "- sound: the reason is clear, grounded in the input, and consistent with the suggested category/chart logic.",
          "- weak: the reason is vague, partly generic, or misses an important detail.",
          "- wrong: the reason is incorrect, contradicts the input, or invents facts.",
          "",
          "Pass if the label is sound or weak. Fail only if the label is wrong.",
          'Important disclosure to include in your reasoning: "Judge note: this judgment was produced by a local Ollama model (qwen2.5:3b), which is also one of the compared worker models; treat it as a rubric check, not ground truth."',
        ].join("\n"),
        provider: "ollama:chat:qwen2.5:3b",
        threshold: 0.5,
      },
    ],
  };
}

export default function loadCases() {
  // Default: non-held-out cases only (the eval run). Held-out cases stay separate.
  return loadAllCases()
    .filter((c) => !c.held_out)
    .map(toPromptfooTest);
}
