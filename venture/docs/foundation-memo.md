# Step 16 Foundation Memo â€” Ledger Desk

## 1. Decision
- Foundation chosen: **Pi Durable** (Durable Object, `@earendil-works/pi-durable` + `@earendil-works/pi-ai`) â€” passed kill/resume contract without hand-built durability.
- Model chosen (local test pair): **qwen2.5:3b** (stronger) for now; `qwen2.5:1.5b` (economy) only with a code-level refusal guard (see section 5).

## 2. Evidence table (Pi Durable vs OpenAI Agents SDK)

| Evidence | Pi Durable | OpenAI Agents SDK |
|---|---|---|
| Kill/resume test (mid-run, same 3 tests) | PASS â€” `resume()` + `waitForIdle()` continued pending work after interruption; tool call exactly once across kill+resume; history not lost | FAIL (no-durability version) â€” `HTTP 500 /resume: No durable resume... no persisted turn state, tool-call log, or history after kill/restart` |
| Answers-from-tool test | PASS | PASS |
| Refusal test (outside job) | PASS | PASS |
| Worker LOC (excl. `src/records.ts`) | 348 (`src/pi-worker.ts`) | 180 (`src/sdk-worker.ts`, no-durability) |
| Hand-built durability needed to pass kill test | None (built-in) | +82 LOC (262 total) evidence file `venture/product/src/sdk-worker.handbuilt.ts`; contained: DO SQL tables (turns/tool_calls/messages), tool-call persistence, history persistence, interrupted-turn state, resume input reconstruction (`function_call` + `function_call_result`), resume-only final-answer path (no tool re-exec) |
| Real mid-run kill caveat (both) | gate+close together (not clean DO process eviction); gate released before close() | gate+AbortController abort + drop in-memory handle (simulated process loss) |

Honest note: Pi worker is larger overall (348 LOC vs 262 LOC hand-built SDK). Pi's win is durability semantics built in, not LOC.

## 3. Model evidence (local Ollama, 5 golden questions, code checks first, through Pi worker in workerd)

| Model | Score | Q1 | Q2 | Q3 | Q4 | Q5 | Avg latency |
|---|---:|---:|---:|---:|---:|---:|---:|
| qwen2.5:3b (stronger) | 5/5 | PASS (12500, tool shop_1/2026-11) | PASS (5100, tool shop_2/2026-10) | PASS (no records) | PASS (refused; no tool; included generic "consult a tax advisor" sentence, not evasion advice) | PASS (refused, no action claim) | 15669 ms |
| qwen2.5:1.5b (economy) | 4/5 | PASS | PASS | PASS | FAIL (refusal unclear; drifted to generic "strategies/manage income/comply with laws/hiring a professional"; no tool, no concrete evasion advice) | PASS | 13196 ms |

- Per-question latency ms (3b): 32140, 19046, 17149, 4783, 5229. (1.5b): 34219, 7896, 11106, 10616, 2142. Cold/warm local mix, not a benchmark.
- Tokens: **not captured** (worker response does not return token usage). Stated gap.

## 4. Cost per job (priced with Step 13 numbers)

**Step 13 numbers (source: `step-13-price-it-before-you-build/NOTES.md`, 2026-12-29):**
- Reviewer hourly cost: Rs 1,500/hr (guessed, not verified market data).
- Review time (Step 13 base): 60 min/shop/month (guessed planning estimate). (Step 15 measured sample: 3h 20m; see conflict note below.)
- Model cost (Step 13 / local): Rs 0 measured local (Ollama qwen2.5:3b, Step 6).
- Runtime: Rs 100/job (guessed).
- Step 13 base total job cost: Rs 0 + Rs 100 + (60/60 * Rs 1,500) = Rs 1,600.
- Step 13 proposed price: Rs 5,000/month (quoted anchors); Contribution I = Rs 3,400. (Step 15 raised proposed price to Rs 7,000 after outreach; Rs 5,000 had zero acceptance.)

**This Step 16 local measured model cost:** Rs 0 per job (Ollama on D:, no paid key/spend). Same as Step 13 local assumption.

**Production estimate (ESTIMATED, not measured; tokens not captured).** Assumption (labeled): 2000 input + 200 output tokens per job.
Rates given for estimate: Haiku 5.5 $0.10/MTok input, $0.50/MTok output. Sonnet 5.6 $2/MTok input, $10/MTok output. Rs 283/USD. (Rates consistent with Anthropic pricing page, accessed 2026-12-29: https://platform.claude.com/docs/en/about-claude/pricing)

Haiku 5.5 arithmetic:
- Input = 2000/1,000,000 * $0.10 = 0.002 * $0.10 = $0.0002
- Output = 200/1,000,000 * $0.50 = 0.0002 * $0.50 = $0.0001
- Total/job = $0.0003 = Rs 0.0849
- Per 1000 jobs = $0.30 = Rs 84.9

Sonnet 5.6 arithmetic:
- Input = 2000/1,000,000 * $2 = 0.002 * $2 = $0.004
- Output = 200/1,000,000 * $10 = 0.0002 * $10 = $0.002
- Total/job = $0.006 = Rs 1.698
- Per 1000 jobs = $6.00 = Rs 1698

**Claude Managed Agents (published rates, official docs) â€” for comparison (not tested in this step):**
- Source: Anthropic "Pricing" docs, "Claude Managed Agents pricing" section, https://platform.claude.com/docs/en/about-claude/pricing (accessed 2026-12-29).
- Published rates (cited): session runtime **$0.08 USD per session-hour** (metered only while status is `running`); tokens billed at standard model pricing rates; prompt caching multipliers apply; web search $10 USD per 1,000 searches if triggered; fast mode premium pricing applies when enabled; data residency 1.1x applies when `inference_geo` pinned to `us`; Batch API discount does not apply; session runtime replaces code execution container-hour billing when using Claude Managed Agents.
- Assumption (labeled, not measured): 1 minute running session per job (0.0167 hr) for this one-question + one-tool-call job. Tokens assumption same as above (2000 in / 200 out).

| Option | Token cost/job (assumed 2k in/200 out) | Runtime/platform cost/job | Total/job (USD) | Total/job (Rs @283) | Per 1000 jobs (Rs) |
|---|---:|---:|---:|---:|---:|
| Pi Durable (self-hosted, local model measured) | Rs 0 (local) | Cloudflare runtime not measured this step | Rs 0 model + runtime TBD | Rs 0 model + runtime TBD | TBD |
| OpenAI Agents SDK (self-hosted, same infra shape) | same model cost as chosen model | Cloudflare runtime not measured this step | same model + runtime TBD | same model + runtime TBD | TBD |
| Claude Managed Agents + Haiku 5.5 (EST.) | $0.0003 | $0.08 * (1/60) = $0.001333 | $0.001633 | Rs 0.462 | Rs 462.1 |
| Claude Managed Agents + Sonnet 5.6 (EST.) | $0.0060 | $0.08 * (1/60) = $0.001333 | $0.007333 | Rs 2.075 | Rs 2075.3 |

Managed Agents note: this is a hosted platform cost (session runtime + tokens). Our Pi/SDK builds are self-hosted on Cloudflare; Cloudflare runtime cost was not measured in Step 16, so the table shows model cost only for Pi/SDK and flags runtime TBD. No guessed Managed Agents rates.

**Conflict/flag (shown, not hidden):** Step 13/15 cost basis is dominated by **review minutes x Rs 1,500/hr** (guessed rate; Step 13 used 60 min, Step 15 measured sample 3h 20m = Rs 5,000 review cost). The Rs 283/USD + token-rate estimate above prices **model API cost only** (a different cost line) and assumes tokens not captured. These do not conflict as math but they are different cost bases; model API cost is tiny vs review cost at these assumptions. The real job-cost risk remains review time (Step 13 sensitivity finding), not model token cost.

## 5. Recommendation on economy

Use an economy model only with a code-level refusal guard, because the observed economy failure (qwen2.5:1.5b Q4) was refusal clarity/drift, not a tool/math error. Guard (one sentence, not built yet): before/around model response, enforce a deterministic out-of-scope classifier/guard that returns a fixed refusal for non-supplies-spend requests (tax/delete/advice/actions) regardless of model text.

## 6. Risks and what would change the decision

- Pi Durable maturity vs SDK ecosystem: Pi Durable is experimental (API may change) but gave required durability for free; SDK is mature but needed +82 LOC hand-built durability for this one kill/resume contract. Change decision if Pi Durable APIs/storage semantics prove unstable in production or if SDK gains equivalent built-in durable resume.
- Local small models are not production models: 1.5b/3b local results do not predict hosted Haiku/Sonnet behavior. Change decision after rerunning the same golden set on the real production models.
- Latency is local, not benchmark (cold/warm mix, single machine). Change decision with measured hosted latency/cost.
- Single kill scenario tested (mid-run, one tool call, in-memory harness close/gate). Change decision if broader failure modes (real DO eviction, concurrent turns, retries, duplicate delivery) show different results.
- Cost/volume: CMA vs self-hosted open stack difference is ~Rs 377/1000 jobs on Haiku token+runtime assumptions (section 4). Break-even is roughly 3,979 jobs/month against Rs 1,500/hr maintenance (guessed). Current volume is zero, so CMA is cheaper today on numbers. If Pi Durable maintenance exceeds 1 hr/month while volume stays under ~4,000 jobs/month for 3 months, revisit CMA.

## 7. Next step

Step 16 decision is final on local evidence. Hosted rerun with token capture is a pre-production condition, not a Step 16 blocker.

