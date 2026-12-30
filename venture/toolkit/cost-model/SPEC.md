# Cost model spec (Step 13)

Date: 2026-12-29. Owner: founder (me). This is my spec before code.

## Job

One job = one month of books closed for one small shop (1 shop, independent retailer).

## Kinds of work (per job)

| Kind of work | Items per job | Tokens in per item | Tokens out per item | Model | Label |
| --- | ---: | ---: | ---: | --- | --- |
| Categorizing transactions | 300 | 800 | 120 | qwen2.5:3b (local Ollama, Step 6) | items guessed; tokens measured from Step 6 eval (avg ~879 total tokens/case, split approx 769 in / 110 out) |
| Matching bank lines | 100 | 800 | 120 | qwen2.5:3b (local Ollama, Step 6) | items guessed; tokens guessed (same shape as categorizing, labelled guessed) |
| Chasing exceptions | 20 | 800 | 120 | qwen2.5:3b (local Ollama, Step 6) | items guessed; tokens guessed |
| Preparing month reports | 4 | 1200 | 300 | qwen2.5:3b (local Ollama, Step 6) | items guessed; tokens guessed |

Notes:
- "Items per job" are guessed planning estimates (not measured).
- Token counts per item for categorizing are based on Step 6 eval report averages (measured local run): avg total ~879 tokens/case (prompt ~769, completion ~110). Other kinds use guessed token counts labelled guessed.
- Model cost is Rs 0 (measured local Ollama, Step 6 actual cost $0.000000 per case/job). No paid API.

## Runtime and review

| Input | Value | Label |
| --- | ---: | --- |
| Runtime cost per job | Rs 100 | guessed Rs (not measured in Rs). Wall time/DB rows/DO requests measured in Step 18 door-direct run (2026-12-30, Neon dev, 50 jobs): see `venture/product/docs/cost-report.md` |
| Review minutes per shop per month | 60 minutes | guessed (planning estimate, not verified) |
| Reviewer hourly cost | Rs 1,500/hour | guessed (assumed cost, not verified market data) |

## Prices (one object, date read)

- Date read: 2026-12-29
- Proposed price (first price): Rs 5,000 per closed month (quoted anchor from interviews: INT-01 Rs 5,000, INT-02 Rs 4,000, INT-04 Rs 3,000, INT-05 Rs 6,000, INT-06 Rs 7,000; INT-03 paid nobody but 20 hours) — decision by me.
- Currency: PKR (Rs)

## Model pricing

- qwen2.5:3b local Ollama: Rs 0 per token (**estimate** for this model; Step 6 local run observed $0.000000 but model cost treated as estimate per Step 18 instruction). Date read 2026-12-29.

## Tests (3)

1. **Job cost is sum of parts:** total job cost = model cost + runtime cost + review cost. With model cost Rs 0, runtime Rs 100, review 60 min @ Rs 1500/hr = Rs 1500, total = Rs 1600.
2. **Price below cost gives negative contribution:** if price is Rs 1,000 and job cost is Rs 1,600, contribution = -Rs 600.
3. **Changing review minutes changes only review cost and contribution:** changing review minutes from 60 to 30 changes review cost from Rs 1500 to Rs 750 and total from Rs 1600 to Rs 850; model cost and runtime cost stay the same.

## Out of scope

- No paid API.
- No real customer data.
- No claims that guessed numbers are measured.