# Step 2: How AI Workers Work — Notes

**Done when:** my tiny worker runs one tool in a loop with a five-turn cap and a five-cent cap, traces every call to `trace.json`, has one real run recorded with its cost, and its fixture tests pass with no key, including the turn-cap and dollar-cap tests.

## How this session ran

I asked my AI teammate to work without stopping and not ask me questions. Anthropic needs a $5 minimum purchase and Gemini was also paid for me, so I chose a local Ollama model: it costs $0 and needs no API key. Every grader and reviewer in this session was an AI, not a person.

## What I did

- `.env.example`: shows that the local run needs no API key and lists the optional `OLLAMA_BASE_URL` and `OLLAMA_MODEL` overrides.
- `README.md`: explains the worker's files, how to run it and the tests, and how to start Ollama if it is not already running.
- `package.json`: sets the project up as strict TypeScript on Node >= 24 with `openai` and `zod`, plus the run, test and typecheck scripts.
- `package-lock.json`: locks the package versions installed for the worker.
- `tsconfig.json`: holds the strict TypeScript compiler settings for `src/` and `test/`.
- `vitest.config.ts`: tells Vitest how to run the tests.
- `src/categories.ts`: defines the typed `lookupCategories` tool and its made-up bakery chart of accounts.
- `src/worker.ts`: runs the agent loop, computes token cost, enforces the five-turn and five-cent caps in code, and writes the trace.
- `src/ollama-client.ts`: talks only to Ollama's OpenAI-compatible endpoint at `http://localhost:11434/v1`, using the dummy placeholder key `"ollama"`.
- `src/run.ts`: runs the real task once, writes `trace.json`, and saves the real model responses to the recorded fixture.
- `fixtures/recorded-run.json`: holds the real `qwen2.5:3b` responses from my local Ollama run so the offline tests can replay them.
- `fixtures/always-tool.json`: offline fixture where the model keeps asking for the tool, used to prove the five-turn cap.
- `fixtures/expensive-call.json`: offline fixture whose first call costs $0.081 at a test-only paid price, used to prove the five-cent cap.
- `test/worker.test.ts`: three tests that replay the fixtures with no key and no network.
- `trace.json`: the real trace from my local `qwen2.5:3b` run.

## Test results

The first `npm test` failed immediately because Vitest could not find the `vite` package (`Cannot find package 'vite'`). I fixed that by installing `vite` as a dev dependency. After that, all tests passed, and `npm run typecheck` passed. The tests replay saved fixtures, so they need no key and no network.

```text
> npm test -- --reporter=verbose
> vitest run --reporter=verbose

 RUN  v5.1.2 C:/Users/abc/Desktop/Startup-Academy/learn-ai-native-startup/venture/toolkit/tiny-worker

 ✓ test/worker.test.ts > tiny worker loop (no key, no network) > calls the tool once with the right input and stops on the model's answer 17ms
 ✓ test/worker.test.ts > tiny worker loop (no key, no network) > stops at the five-turn cap with a clear reason when the model keeps asking for the tool 6ms
 ✓ test/worker.test.ts > tiny worker loop (no key, no network) > stops at the five-cent dollar cap on an expensive first call 5ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
```

My first attempt at a real run stopped before any API call because no API key was available. After I set up local Ollama with `qwen2.5:3b`, the real run succeeded.

## Code review

- **Turn cap:** `MAX_TURNS = 5` in `src/worker.ts`. The loop makes at most five model calls; if turn 5 still asks for a tool, the code does not run the tool again and stops with `turn_cap`. It is enforced in code, not requested in the prompt.
- **Dollar cap:** `MAX_COST_USD = 0.05` in `src/worker.ts`. After each model call the code adds that call's token cost and stops with `cost_cap` once the run reaches $0.05 or more. The real local price is $0 per token; the cap test uses a synthetic paid price ($3 input / $15 output per million tokens) and stops a $0.081 first call in code.
- **Tool description:** `lookupCategories` says what it returns (a made-up bakery chart of accounts and a suggested category) and when to use it (when a task asks for a category for a bank line), with a typed `bankLine` input schema. The model asked for it on turn 1 of the real run instead of guessing.
- **No secrets:** the local run needs no API key; `"ollama"` is only a dummy placeholder, `trace.json` has no key or auth header, and `.env` stays git-ignored. I did not read or print any `.env` file.
- **Made-up data only:** the chart of accounts, bakery and bank line in the worker are made up; no real customer or business data is used.

## My real run

I ran `npm run run` in `venture/toolkit/tiny-worker/` with local Ollama `qwen2.5:3b`.

| Turn | Model stop reason | Loop stop reason | Tool requested | Input tokens | Output tokens | Cost | Time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `tool_use` | not set (loop continued) | `lookupCategories` with `bankLine: "METRO FLOUR SUPPLY 4,250.00 DR"` | 287 | 36 | $0.000000 | 27,943 ms |
| 2 | `stop` | `model_answer` | none | 484 | 68 | $0.000000 | 14,931 ms |
| **Total** | | **`model_answer`** | **1 tool call** | **771** | **104** | **$0.000000** | **42,874 ms** |

- **Stop reasons:** on turn 1, `modelStopReason: "tool_use"` means the model asked for `lookupCategories`; my code checked the input, ran the tool, and sent the result back, so the loop did not stop on that turn. On turn 2, `modelStopReason: "stop"` means the model gave its final answer, so the loop stopped with `loopStopReason: "model_answer"`.
- **Why call 2 reads more tokens:** turn 2 sent 484 input tokens instead of 287 because the second call resent the whole conversation so far: my task, the assistant's tool request, and the tool result with the chart of accounts. It also wrote 68 output tokens instead of 36 because the final answer is longer than the tool call.
- **Result:** the model suggested **Bakery Ingredients** and said `FLOUR` matched that category in the made-up bakery's chart of accounts.
- **Cost and secrets:** both calls cost $0 because the local model runs on my computer, total $0.000000. No key appears in `trace.json`.

## The six words in my own words, tied to Ledger Desk and the bakery tool

- **Model:** the language model that reads the conversation and writes the next reply. It does not read the books by itself. In my real run, the local `qwen2.5:3b` model read the task about `'METRO FLOUR SUPPLY 4,250.00 DR'` and decided to ask for the bakery chart of accounts before answering.
- **Token:** a small piece of text the model reads or writes, and the unit I use to count usage. My trace counts input tokens and output tokens on every call. The total was 771 input and 104 output tokens, and at the local price of $0 per token the cost was $0. Cost is calculated as `(input tokens × input price + output tokens × output price) / 1,000,000`.
- **Tool:** a function my code runs when the model asks. My tool is `lookupCategories`: it takes a typed `bankLine` and looks it up in a made-up bakery chart of accounts. On turn 1 the model asked for it with `bankLine: "METRO FLOUR SUPPLY 4,250.00 DR"`, and my code ran it and returned the bakery categories. The model never edits or queries the chart directly.
- **Agent loop:** the code in `src/worker.ts` that calls the model, checks for a tool request, runs the tool, sends the result back, and repeats until the model answers or a cap stops it. In my real run it took one tool turn and one answer turn, then stopped with `model_answer` under both caps.
- **MCP server:** a standard server that offers tools, resources and prompts to any MCP client, such as Claude, ChatGPT or my own worker. It does not think or choose the next step; the client's agent loop does. I do not build one in Step 2. Later, Step 21 shows how tools such as `lookupCategories` will be offered through a remote MCP server.
- **AI Worker:** an agent loop made reliable enough to trust with a real job, like an employee: a clear job, tools, memory, limits, review and a known cost per result. My tiny worker is Ledger Desk's first working sketch. It has a real run at $0 and code-enforced caps, but it still lacks memory, review and production reliability.

## Dr. Gilsdorf grades for the six-words explanation

I graded my explanation with an AI grader, not a person. Unsupported claims stayed at 0 in every round.

| Version | Clear | Specific | Honest | Unsupported claims |
| --- | --- | --- | --- | --- |
| Draft | 7.5 | 8 | 9 | 0 |
| Round 1 | 8.5 | 9 | 9 | 0 |
| Round 2 | 9.5 | 9.5 | 9.5 | 0 |

- **Draft to Round 1:** I tied each word to the bakery tool and the real run, and I added plain "it is not" lines so the model, tool and MCP server are not confused with the loop or the worker.
- **Round 1 to Round 2:** I added the exact real trace numbers (287/36 and 484/68 tokens, $0, times), named the made-up bakery data, and stated plainly that the tiny worker is not yet a dependable employee.
- **Open gaps:** I only ran one real task on one local model, and an AI grader is not a person; I do not have evidence yet for how `qwen2.5:3b` handles other bank lines.

## End-of-step check

An AI auditor, not a person, checked the step against the testing targets and README. Unsupported claims were 0.

| Round | Correctness | Safety and privacy | Clarity | Unsupported claims |
| --- | --- | --- | --- | --- |
| 1 (before fixes) | 7 | 9 | 8 | 0 |
| 2 (after fixes) | 9 | 9 | 9 | 0 |

- **What changed after round 1:** I replaced the test expectations with the real trace values (287/36 tokens and `tool_use`; 484/68 tokens and `stop`), replaced the recorded fixture with the real model answers, and rewrote the notes and decision log for the local Ollama setup.
- **Safety and privacy:** `.env` is still git-ignored (`.gitignore:6:.env`), no key is in `trace.json`, and the worker uses only made-up bakery data.
- **Open gaps:** only one real run exists; no person has reviewed the worker; Ollama is installed portably at `D:\ollama` with models in `D:\ollama-models` and needs `ollama serve` after a restart; I still need to review the diff, commit, tag and push.

## Practice questions

- **Score:** 10 / 11
- **My answers:** 1D 2C 3A 4B 5CD 6C 7A 8C 9D 10A 11B
- **Missed:** question 6; I chose C, key is B.
- **Correction:** $0.060 input (20,000 tokens × $3 / 1,000,000) + $0.015 output (1,000 tokens × $15 / 1,000,000) = $0.075 per job.
- **Domain of my miss:** Domain 2.

## What is still unclear

- How reliably `qwen2.5:3b` will request `lookupCategories` on harder bank lines, vague descriptions or multiple categories; I only have one real run.
- How to make Ollama start automatically after a computer restart instead of running `ollama serve` myself.
- How the Step 21 remote MCP server will expose `lookupCategories` while keeping Ledger Desk's tenant and authority checks in my own code.

## What I would do differently

- Install Ollama and put its models on `D:` before the download, because `C:` had very little free space.
- Get a local model running before writing the first fixture, so the tests start from a real trace.
- Set up Ollama to start on login so the worker's real run is always one command away.

## Next step

Step 3: Code You Can Direct. If Ollama is not running after a restart, start it with `ollama serve` before another real run.

## Reflection

- **What I learned:** how a model call, a token, one typed tool, an agent loop, an MCP server and an AI Worker fit together, and how to enforce limits and record a trace in my own code. I also learned that a local model through an OpenAI-compatible endpoint can call a tool and answer for $0.
- **What was hard, and how I got past it:** `C:` had too little space for Ollama, so I used the portable zip on `D:` with models there. The local server stopped once, so I restarted it and ran the worker again. The tests still expected old token numbers, so I updated them from the real trace and re-ran them.
- **What I will learn next on my own:** Step 3, how to direct code I can read and test, and trying a few more bank lines on the local worker to see how the model behaves.
