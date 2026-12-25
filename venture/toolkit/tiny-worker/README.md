# Ledger Desk tiny worker

A hand-built, one-tool AI Worker for Step 2 of the academy. It is deliberately short enough to read every line. It runs on a local Ollama model through Ollama's OpenAI-compatible endpoint, so it needs no paid provider and no API key.

## Files

- `src/categories.ts` — the one tool, `lookupCategories`, and its typed input schema. All accounts and data are made up for a made-up bakery.
- `src/worker.ts` — the agent loop: model call, tool run, result sent back, and three code-enforced stops (model answer, five turns, five cents). The local model costs $0 per token.
- `src/ollama-client.ts` — the only file that talks to the local Ollama endpoint (`http://localhost:11434/v1`). The API key string `"ollama"` is a dummy placeholder only.
- `src/run.ts` — one real run from the command line; writes `trace.json`.
- `fixtures/recorded-run.json` — real model answers captured from the local Ollama run, replayed by tests with no key and no network.
- `fixtures/always-tool.json` — offline fixture that keeps asking for the tool, to prove the five-turn cap.
- `fixtures/expensive-call.json` — offline fixture used with a test-only synthetic price to prove the dollar cap.
- `test/worker.test.ts` — Vitest tests that replay fixtures with no key and no network.
- `.env.example` — shows that no API key is needed for the local run; `.env` stays git-ignored.

## Commands

```sh
npm install
npm test
npm run typecheck
npm run run
```

`npm run run` talks to a local Ollama server at `http://localhost:11434/v1` with model `qwen2.5:3b` by default. No API key is needed. If Ollama is not already running, start it with `ollama serve` and pull the model once with `ollama pull qwen2.5:3b`. Optional overrides: `OLLAMA_BASE_URL` and `OLLAMA_MODEL`.
