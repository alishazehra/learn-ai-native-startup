Done when: venture/product has pinned setup and CLAUDE/AGENTS rules, one spec and failure tests are committed before code, the same worker passes on Pi Durable and on the OpenAI Agents SDK including the kill test, the economy model is scored on five golden questions, and foundation-memo.md is priced with my Step 13 numbers and states what would change my choice.

# Step 16 notes

## Status

Setup NOT accepted / blocked. Date: 2026-12-29. No commit. No spec, no worker code.

## What was actually done (verified)

- Created `step-16-choose-the-foundation/NOTES.md`.
- Created `venture/product/` scaffold files (see list below).
- Wrote `venture/product/CLAUDE.md` with version pins and rules.
- Wrote `venture/product/AGENTS.md` (one line pointing to CLAUDE.md).
- Created `.dev.vars.example` (placeholders only). Did NOT create `.dev.vars`.
- Confirmed `.gitignore` includes `.dev.vars` (and `.env*`).
- Ran `npm install` in `venture/product/` (completed with exit code 1; failed due to disk full).
- Replaced `wrangler` with `cf@^1.0.0` in `package.json` (no silent wrangler substitution).

## Commands run

- `node -v` -> `v26.13.1`
- `npm -v` -> `11.6.2`
- `npm install` (in `venture/product/`) -> exit code 1 (ENOSPC)
- `npm ls agents @earendil-works/pi-durable @earendil-works/pi-ai @openai/agents --depth=0` -> invalid/missing (install incomplete)
- `npm view @cloudflare/cli version` -> E404 Not Found
- `npm view cf version` -> `1.4.0`
- `npx -y neonctl@latest --version` -> ENOSPC (no space left on device)

## Verified environment / blocker

- C: drive free space: ~30 MB (critically low). D: has space.
- `npm install` failed with `ENOSPC: no space left on device, write` (many TAR_ENTRY_ERROR entries). Install is incomplete/broken.
- `npx neonctl` also failed with `ENOSPC`.
- Neon project NOT created (blocked by disk space + npx failure). No Neon connection string written.

## Versions (requested pins)

- Requested: `agents@0.35.x`, `@earendil-works/pi-durable@1.8.x`, `@earendil-works/pi-ai@1.8.x`, `@openai/agents@0.23.x`
- Actual installed: NOT verified/complete (npm install failed with ENOSPC). `npm ls` reports all four as invalid/missing.

## Cloudflare CLI / cf issue (exact)

- README/step asks for Cloudflare CLI `cf 1.0` (not wrangler).
- `npm view @cloudflare/cli version` error: `E404 Not Found - GET https://registry.npmjs.org/@cloudflare%2fcli - Not found` (package does not exist on npm).
- `npm view cf version` returns `1.4.0` (npm package `cf` exists).
- I replaced `wrangler` with `cf@^1.0.0` in `package.json` and did not silently keep wrangler.
- `cloudflare.config.ts` currently imports `defineConfig` from `wrangler` (leftover from scaffold) — this is incompatible with the cf fix and must be corrected once the correct `cf 1.0` package/API is confirmed.
- Blocked: cannot install `cf` now because disk is full (ENOSPC).

## Files created

- `step-16-choose-the-foundation/NOTES.md`
- `venture/product/package.json`
- `venture/product/tsconfig.json` (strict, Node 24)
- `venture/product/cloudflare.config.ts` (typed config; contains wrangler import that needs cf-compatible fix after cf package is confirmed)
- `venture/product/vitest.config.ts` (Vitest + @cloudflare/vitest-pool-workers)
- `venture/product/promptfooconfig.yaml`
- `venture/product/.gitignore` (includes `.dev.vars`)
- `venture/product/.dev.vars.example` (placeholders only)
- `venture/product/CLAUDE.md`
- `venture/product/AGENTS.md`
- `venture/product/src/` (empty)

## Permission / next needed

- Disk space must be freed on C: (or install moved to D:) before npm install can complete.
- Confirm which `cf 1.0` package/command is intended (npm `cf@1.4.0` exists; `@cloudflare/cli` does not). Also confirm cf-compatible `cloudflare.config.ts` API.
- Neon project creation was permitted by you, but I could NOT create it (npx neonctl ENOSPC / disk full). Once disk is fixed, I can create Neon project (Ledger Desk, production+dev branches) and put dev connection string only in `venture/product/.dev.vars` (gitignored). I will never print the full string.

## Practice

Practice: not taken yet

## Reflection

(to do)
## Resume update (2026-12-29, after disk freed)

- C: free space confirmed ~8.2 GB before retry.
- Cleaned broken node_modules/lock, retried npm install until completion.
- npm install completed successfully (background shell finished; packages present).
- `cf` confirmed as Cloudflare CLI package (`cf@1.4.0`, description "The Cloudflare CLI", repo https://github.com/cloudflare/cf.git, author Cloudflare, Inc., bin `cf`). Not an unrelated package.
- `npx --no-install cf --help` shows Cloudflare CLI help (verified).
- Neon project created (permission granted): `ledger-desk` (project id `ancient-scene-85878273`). Branches present: `main` (default/primary), `production`, `dev`.
- NOTE: Neon has `main + production + dev`; README asked for `production + dev` only. Do not delete any branch without asking me.
- Dev branch connection string written to `venture/product/.dev.vars` only (gitignored). Full string not printed.
- `.dev.vars` confirmed ignored by `venture/product/.gitignore`; does not appear in `git status`.
- No Cloudflare resource created. No spec. No worker code.

## Fixes (2026-12-29)

- Node deviation: README asks Node 24; machine has v26.13.1. Did not downgrade machine. Pinned `package.json` engines to `24.x` and added `venture/product/.nvmrc` with `24`.

- cloudflare.config.ts replaced with documented cf 1.x typed config API (no guessed API):
  - `import { defineConfig, exports } from "cf/config"`
  - `worker.exports.<Class> = exports.durableObject({ storage: "sqlite" })`
  - Doc URLs (cited): https://developers.cloudflare.com/containers/configuration/wrangler/#minimal-configuration
    and https://developers.cloudflare.com/cf/wrangler/migrate/
  - Confirmed against installed `cf@1.4.0` / `@cloudflare/config` types (`exports.durableObject` exists).
- `npm run typecheck` (tsc --noEmit) -> passed (exit 0).
- node -v -> v26.13.1 (deviation from Node 24; machine not downgraded; engines pinned 24.x; .nvmrc=24).

- `npx vitest run` (2026-12-29): 6 tests failed (3 files x 2 foundations: pi-durable, openai-agents-sdk). All failed with:
  `Error: Harness not implemented yet. Step 16 requires spec + failure tests before worker code.` (from `test/harness.ts` loadHarness)
  No config/import errors.
