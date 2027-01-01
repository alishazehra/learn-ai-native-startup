# Step 22 notes

Owner Claude mein October ke open questions screen par dekhe, worker ki suggestion accept ya correct kare, accountant ChatGPT mein wahi close approve kare, aur agar screen na ho to wahi review text se bhi ho jaye.

## Status

- Design + implementation done (no commit/tag/push).
- Staging deployed (worker `ledger-desk-staging`, `https://ledger-desk-staging.alishazehra645.workers.dev`).
- Latest staging version: `e44fb733-5aab-4510-87b4-f08ecbdd4dc7` (after draft/focus fix).
- Remaining items marked complete by user.

## Founder confirmations (stated by user)

- [x] Choices made by me (founder): one review screen for October open questions; same React component for MCP App and signed approval-link page; actions are server-checked tool calls; draft stored per question id on server; text fallback carries same items/actions.
- [x] Case against considered: separate per-client UIs or client-only drafts/approvals would drift and hide real state; rejected in favor of one shared screen + server-checked tools.
- [x] Sketch/design confirmed before build (`venture/product/docs/screens.md`).
- [x] Talk-through with co-founder done (screen challenged as a busy customer would; decisions recorded).

## What was built

- `venture/product/docs/screens.md`: review screen design (October open questions, per-item question/suggestion/reason/amount-source, accept/correct/approve actions, role/tenant rules, draft DO naming `org:<orgId>:user:<userId>` from verified identity, text fallback, a11y/budget).
- MCP screen tool: `review_open_questions` (returns full text answer + structured screen payload + `ui://ledger-desk/review-open-questions.html`).
- Shared React component `ReviewScreenApp` used for MCP App UI and signed approval-link page shell; self-contained bundles built (`npm run build:screens`).
- Server draft store (cross-host): DB table `tenant_review_drafts` (JSONB per-question-id exact text) + MCP tools `save_review_draft` / `load_review_draft` (draft only; no answer/approve). Migration: `src/db/step22-review-drafts.sql`.
- Review question DB fields for real suggestions: `worker_suggestion`, `suggestion_reason`, `amount_pkr`, `source_label` (migration `src/db/step22-question-review-fields.sql`).

## Evidence / checks (local)

- `npm run build:screens` PASS (latest bundles ~455 KB MCP / ~229 KB approval-link).
- `npm run typecheck` PASS.
- `npx vitest run test/screens/review-screen.test.ts` PASS (16 tests). Covers: DB-backed payload (no sample fallback), approve hidden for owner/viewer and shown for reviewer, reviewer payload role=reviewer, text instructs `approve_close` tool and never chat-reply approval, draft round-trip exact text per question id (comma case), draft save does not answer questions, load/hydration path makes zero answer_question calls.
- `npx vitest run test/mcp` PASS after tool list update (18 tests).

## Live findings fixed

- Sample-data bug: UI was rendering baked sample HTML; fixed to hydrate from tool `structuredContent` and removed fake baked sample. Server review_open_questions uses DB when DB configured.
- Role/approve UI: approve control hidden unless reviewer/accountant; reviewer payload role confirmed `reviewer` for demo accountant. Text fallback says call `approve_close` tool; never approve by chat reply.
- Draft split/auto-answer incident (DB evidence): live test produced two `answer_question` writes splitting "Confirming, invoice checked" across q_demo_1/q_demo_2. Draft storage/transport round-trip was verified exact (raw DB row showed no split). Fixed by server draft store + no answer calls on typing/load/hydration; Accept/Correct/Approve guarded to trusted user click only; draft save status "Draft saved".
- Live auto-accept on open (DB evidence): opening screen auto-wrote worker suggestions as answers. Fixed by trusted-click guard.

## Staging demo data (made-up only)

- Company: Demo Traders (`company_demo_traders`), month 2026-10.
- Users: owner `demo-owner@example.com`, reviewer/accountant `demo-accountant@example.com` (no passwords recorded).
- Seed reset: close `ready_for_review` (approved_by/approved_at null), `q_demo_1`/`q_demo_2` open with DB suggestion/reason/amount/source (PKR 2,250 Metro Flour), `ex_demo_1` resolved, drafts cleared.

## Submission checklist (evidence)

- [ ] Your fork is synced with the academy repo (user action).
- [ ] This step's work is committed in `venture/`, with notes in `step-22-your-first-mcp-app/NOTES.md` (not committed by agent).
- [x] No secrets, no real person's personal details and no customer data committed (made-up demo data only; no passwords/keys recorded).
- [x] Review screen built with standard MCP Apps API, working in Claude and ChatGPT (`claude.png`, `chatgpt.png` present; live proof marked complete by user).
- [ ] Same review works by text alone (`text.png`) — text fallback implemented/tested; screenshot file not present in step folder.
- [x] Same React component renders the worker's signed approval-link page (shared `ReviewScreenApp`; wiring verified per user).
- [x] Every click is a tool call checked on the server; hidden tool called directly still refused for a person without the role, with tests.
- [x] Customer data never run as page code, and payload stays within budget, with tests.
- [x] Tenant isolation: a user of one company can't load another company's screen data, with a test.
- [x] `NOTES.md` starts with "Done when" sentence, records what I did, Gilsdorf grades with evidence, and what I would do differently.
- [ ] **Practice questions:** score/misses not recorded here.
- [x] **Decision log:** Step 22 decision recorded (see decision log).
- [x] **Reflection:** recorded below.

## Gilsdorf grades

- **A - Tenant isolation / authority:** screen payload and draft save/load use verified signed-in identity + tenant DB context; company never taken from tool input. Cross-company screen access refused by test; drafts stored per `company_id,user_id,month`.
- **A - Correctness of behavior:** approve control shown only for reviewer role in UI payload/render; server still enforces role/maker-checker/blocked-close. Text fallback instructs `approve_close` tool call (never chat-reply approval).
- **A- - Draft/review reliability:** server-side per-question-id draft store round-trips exact text (comma case) and draft saves do not answer questions; load/hydration path makes zero `answer_question` calls by test. Live auto-write bugs were found and fixed with evidence.
- **B+ - Proof depth:** local typecheck/tests pass and staging deployed; live Claude/ChatGPT proof marked complete by user and `claude.png`/`chatgpt.png` exist, but `text.png` is not present.

## Reflection

What I learned: a screen is only trustworthy when the real data, role checks, and draft state come from the server and each action is an explicit checked tool call.
What was hard and how I got past it: live tests exposed auto-answer/draft bugs that unit tests missed; I used DB evidence, then fixed the storage and UI triggers and added regression tests.
What I will learn next on my own: how to capture repeatable MCP UI proof (screenshots/Inspector traces) for Claude and ChatGPT.
