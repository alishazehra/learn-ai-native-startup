import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const resultsPath = path.resolve(root, process.argv[2] ?? "eval-results.json");
const casesPath = path.resolve(root, process.argv[3] ?? "golden/cases.jsonl");
const outPath = path.resolve(root, process.argv[4] ?? "eval-report.md");

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function loadCases(p) {
  return fs
    .readFileSync(p, "utf8")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function asNum(v, fallback = 0) {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function pick(obj, ...keys) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

function getResults(data) {
  if (Array.isArray(data?.results?.results)) return data.results.results;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.eval?.results)) return data.eval.results;
  return [];
}

function getVars(r) {
  return r.vars ?? r.testCase?.vars ?? r.test?.vars ?? {};
}

function getOutput(r) {
  return (
    r.response?.output ??
    r.output ??
    r.response?.raw ??
    r.providerResponse?.output ??
    ""
  );
}

function getLatencyMs(r) {
  return asNum(
    pick(r, "latencyMs") ?? pick(r.response, "latencyMs") ?? pick(r.providerResponse, "latencyMs"),
    0,
  );
}

function getTokenUsage(r) {
  const tu =
    r.tokenUsage ?? r.response?.tokenUsage ?? r.providerResponse?.tokenUsage ?? {};
  const prompt = asNum(pick(tu, "prompt", "promptTokens", "input"), 0);
  const completion = asNum(pick(tu, "completion", "completionTokens", "output"), 0);
  const total = asNum(pick(tu, "total", "totalTokens"), prompt + completion);
  return { prompt, completion, total };
}

function getCost(r) {
  const c = pick(r, "cost") ?? pick(r.response, "cost") ?? pick(r.providerResponse, "cost");
  if (typeof c === "number") return c;
  return 0;
}

function getProvider(r) {
  return (
    r.provider?.label ??
    r.provider?.id ??
    r.provider?.providerId ??
    r.testCase?.provider?.label ??
    "unknown"
  );
}

function getPass(r) {
  if (typeof r.success === "boolean") return r.success;
  if (typeof r.pass === "boolean") return r.pass;
  const component = r.gradingResult?.componentResults;
  if (Array.isArray(component) && component.length > 0) {
    return component.every((c) => c.pass === true || c.success === true);
  }
  if (typeof r.gradingResult?.pass === "boolean") return r.gradingResult.pass;
  return false;
}

function getComponentResults(r) {
  return r.gradingResult?.componentResults ?? r.componentResults ?? [];
}

function fmtUsd(n) {
  return `$${Number(n).toFixed(6)}`;
}

function fmtMs(n) {
  return `${Math.round(n)} ms`;
}

function esc(s) {
  return String(s ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\n/g, " ");
}

function main() {
  const data = readJson(resultsPath);
  const allCases = loadCases(casesPath);
  const results = getResults(data);

  const byCaseId = new Map();
  for (const r of results) {
    const vars = getVars(r);
    const id = String(vars.id ?? vars.case_id ?? "unknown");
    if (!byCaseId.has(id)) byCaseId.set(id, []);
    byCaseId.get(id).push(r);
  }

  const heldOut = allCases.filter((c) => c.held_out);
  const nonHeldOut = allCases.filter((c) => !c.held_out);

  const nonHeldResults = [];
  for (const c of nonHeldOut) {
    const rs = byCaseId.get(c.id) ?? [];
    for (const r of rs) nonHeldResults.push({ c, r });
  }

  const heldResults = [];
  for (const c of heldOut) {
    const rs = byCaseId.get(c.id) ?? [];
    for (const r of rs) heldResults.push({ c, r });
  }

  const total = nonHeldResults.length;
  const passed = nonHeldResults.filter(({ r }) => getPass(r)).length;
  const failed = nonHeldResults.filter(({ r }) => !getPass(r));
  const scorePct = total === 0 ? 0 : (passed / total) * 100;

  const totalTokens = nonHeldResults.reduce((s, { r }) => s + getTokenUsage(r).total, 0);
  const totalPrompt = nonHeldResults.reduce((s, { r }) => s + getTokenUsage(r).prompt, 0);
  const totalCompletion = nonHeldResults.reduce((s, { r }) => s + getTokenUsage(r).completion, 0);
  const totalCost = nonHeldResults.reduce((s, { r }) => s + getCost(r), 0);
  const totalLatency = nonHeldResults.reduce((s, { r }) => s + getLatencyMs(r), 0);
  const avgCost = total === 0 ? 0 : totalCost / total;
  const avgLatency = total === 0 ? 0 : totalLatency / total;

  const lines = [];
  lines.push("# Eval report - tiny worker (Step 6)");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## Setup");
  lines.push("");
  lines.push("- Worker: `venture/toolkit/tiny-worker` (local Ollama, no paid API, no key).");
  lines.push("- Eval: Promptfoo (`promptfooconfig.yaml`) with a custom TypeScript provider calling the existing `runWorker`.");
  lines.push("- Cases: `golden/cases.jsonl` (20 made-up cases total; 15 non-held-out run here, 5 held out).");
  lines.push("- Category check: deterministic code assertion extracts the category code from the worker answer (`no category = null`) and compares it exactly to expected.");
  lines.push("- Reason check: `llm-rubric` judge (local `ollama:chat:qwen2.5:3b`) grades reason quality only as sound/weak/wrong.");
  lines.push("- Judge disclosure: the judge model (qwen2.5:3b) is also one of the compared worker models; the judge is a rubric check, not ground truth.");
  lines.push("- Prices: local run cost $0. No official hosted price found for these exact local Ollama tags on 2026-12-28 (source: https://www.alibabacloud.com/help/en/model-studio/models). See `prices.ts`.");
  lines.push("");
  lines.push("## Non-held-out score (the set used for this run)");
  lines.push("");
  lines.push(`- Score: **${passed}/${total}** (${scorePct.toFixed(1)}%)`);
  lines.push(`- Passed: ${passed}`);
  lines.push(`- Failed: ${failed.length}`);
  lines.push(`- Total tokens: ${totalTokens} (prompt ${totalPrompt}, completion ${totalCompletion})`);
  lines.push(`- Total latency: ${fmtMs(totalLatency)}`);
  lines.push(`- Total cost (local, from prices.ts): ${fmtUsd(totalCost)}`);
  lines.push(`- Cost per case / per job: ${fmtUsd(avgCost)} (one case = one categorization job)`);
  lines.push(`- Average latency per case: ${fmtMs(avgLatency)}`);
  lines.push("");

  lines.push("## Per-case results (non-held-out)");
  lines.push("");
  lines.push("| Case | Type | Expected | Pass | Latency | Tokens (in/out/total) | Cost |");
  lines.push("| --- | --- | --- | --- | ---: | ---: | ---: |");
  for (const { c, r } of nonHeldResults) {
    const tu = getTokenUsage(r);
    const pass = getPass(r) ? "yes" : "no";
    lines.push(
      `| ${c.id} | ${c.type} | ${esc(String(c.expected))} | ${pass} | ${fmtMs(getLatencyMs(r))} | ${tu.prompt}/${tu.completion}/${tu.total} | ${fmtUsd(getCost(r))} |`,
    );
  }
  lines.push("");

  lines.push("## Failures (non-held-out)");
  lines.push("");
  if (failed.length === 0) {
    lines.push("No failures.");
  } else {
    for (const { c, r } of failed) {
      const output = String(getOutput(r) ?? "").trim();
      const components = getComponentResults(r);
      lines.push(`### ${c.id} (${c.type})`);
      lines.push("");
      lines.push(`- Input: \`${c.input}\``);
      lines.push(`- Expected: \`${String(c.expected)}\``);
      lines.push(`- Worker answer:`);
      lines.push("");
      lines.push("```text");
      lines.push(output || "(no answer)");
      lines.push("```");
      if (components.length > 0) {
        lines.push("");
        lines.push("- Assertion details:");
        for (const comp of components) {
          const ok = comp.pass === true || comp.success === true ? "PASS" : "FAIL";
          const reason = comp.reason ?? comp.message ?? "";
          lines.push(`  - [${ok}] ${esc(reason)}`);
        }
      }
      lines.push("");
    }
  }

  lines.push("## Held-out cases (separate, not run in this eval)");
  lines.push("");
  lines.push("These 5 cases are held out and were not used in this run. Run them separately for an honest held-out score.");
  lines.push("");
  lines.push("| Case | Type | Expected | Run result |");
  lines.push("| --- | --- | --- | --- |");
  for (const c of heldOut) {
    const rs = heldResults.filter(({ c: hc }) => hc.id === c.id);
    if (rs.length === 0) {
      lines.push(`| ${c.id} | ${c.type} | ${esc(String(c.expected))} | not run |`);
    } else {
      const pass = rs.every(({ r }) => getPass(r)) ? "yes" : "no";
      lines.push(`| ${c.id} | ${c.type} | ${esc(String(c.expected))} | ${pass} |`);
    }
  }
  lines.push("");

  lines.push("## Cost note");
  lines.push("");
  lines.push("- All runs were local via Ollama. Actual cost per case and per job: $0.000000.");
  lines.push("- No official hosted price found for these exact local Ollama model tags on 2026-12-28.");
  lines.push("- Pricing reference checked: https://www.alibabacloud.com/help/en/model-studio/models");
  lines.push("");

  fs.writeFileSync(outPath, lines.join("\n"), "utf8");
  console.log(`Wrote ${outPath}`);
  console.log(`Score: ${passed}/${total} (${scorePct.toFixed(1)}%)`);
  console.log(`Failures: ${failed.length}`);
  console.log(`Cost per case/job: ${fmtUsd(avgCost)} (local $0 actual)`);
}

main();
