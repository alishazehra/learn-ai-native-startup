# Ledger Desk product (venture/product)

Read this file at the start of every session in this folder. This is the product codebase (Step 16+).

## Version pins (do not upgrade without a decision)

- `agents`: `0.35.x` (Cloudflare; 0.35 supports Pi 1.8)
- `@earendil-works/pi-durable`: `1.8.x`
- `@earendil-works/pi-ai`: `1.8.x`
- `@openai/agents`: `0.23.x` (comparison harness only)
- Node: `24`
- TypeScript: strict mode
- Cloudflare CLI: `cf 1.0` (typed `cloudflare.config.ts`; Durable Objects declared with `exports.durableObject`)
- Tests: Vitest with `@cloudflare/vitest-pool-workers` (Workers runtime)

If asked to use a newer version, stop and ask me first. If upgrading Pi, do it on a dev branch/DO first (Pi 1.8 storage migration is one-way).

## Rules (must follow)

- Read `node_modules/@earendil-works/pi-durable/README.md` before using any Pi Durable API. Never guess an API.
- Tools with side effects save their idempotency key with `api.memo()` first.
- Keys never go in files. Put secrets in `.dev.vars` (git-ignored) or the host secret store. Commit `.dev.vars.example` only.
- Made-up data only in tests and demos. No real customer data.
- Ask me before creating any Cloudflare or Neon resource.
- Write spec and failing tests before worker code. Do not claim tests pass unless they ran.
- Never commit or push. I review and commit in GitHub Desktop.
