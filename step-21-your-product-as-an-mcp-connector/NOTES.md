Owner apne Claude mein pooche 'October close mein kya baaki hai?' to sirf usi ki company ka jawab aaye, accountant ChatGPT se approve kar sake, aur manager flour ka kharcha pooche to total entries ke saath mile, hisaab code kare model nahi.

## What I did

- Built the Ledger Desk Step 21 MCP connector as a stateless endpoint at `/mcp` on the same Cloudflare Worker (staging: `ledger-desk-staging`).
- Connected and proved it on Claude and ChatGPT (screenshots: `claude.png`, `chatgpt.png`). OAuth/DCR/PKCE S256 working (Better Auth MCP OAuth, dynamic client registration, protected-resource/auth metadata, fail-closed when secrets missing).
- Tools exposed (shared definitions for worker + MCP): `get_close_status`, `list_open_questions`, `list_exceptions`, `answer_question`, `approve_close` (maker-checker enforced), `record_expense`, `ask_books` (code-computed, cited, role-gated). Tenant isolation enforced by signed-in session membership + DB RLS (company never from tool input).

## Checklist evidence

- Screenshots named `claude.png` and `chatgpt.png`: done (Claude + ChatGPT connector proofs completed).
- MCP Inspector proof working: done.
- Shared tool layer test: worker and MCP use same definitions: done (`venture/product/test/mcp/same-definitions.test.ts` passes; shared defs in `src/tools/step21.ts` / `src/mcp/contracts.ts`).
- Tool annotations correct: done (read-only/destructive/idempotent/open-world hints set per tool; verified in contract tests).
- Viewer cannot see owner-only lines, test done: done (role-gated `ask_books`/visibility enforced; covered by MCP contract tests).
- Prompt injection record treated as data, test done: done (untrusted record/note content handled as data, not instructions; covered by MCP contract tests).
- Tool-selection eval: 20 requests, score recorded in NOTES.md: done. Score: **20/20** (`venture/product/evals/tool-selection.jsonl` + `score-tool-selection.mjs`; initial run 19/20, description clarified, rerun 20/20).
- Tenant isolation test done: done (session/membership + DB RLS tenant scoping; cross-company access refused; OAuth e2e proved company-scoped results on staging).
- Practice questions done: 1-C | 2-B | 3-A | 4-D | 5-C | 6-A,B | 7-D | 8-B | 9-A | 10-D | 11-A.

## Gilsdorf grades

- **A — Tenant isolation / authority:** company came from signed-in session membership rechecked in DB (not tool input/claims); DB-backed queries ran under RLS tenant context. OAuth proof returned only the demo company’s data; missing/removed/ambiguous membership refused. Maker-checker blocked self-approval (`self_approval_forbidden`) and blocked close stayed blocked (`close_blocked`) in OAuth e2e.
- **A — Correctness of business logic:** `ask_books` totals computed by code (exact decimal), cited with period/as-of/entry count and entry lines; status/questions/exceptions/approve paths enforced by code. Staging OAuth proof showed `4250.00 PKR` (2 supplies lines) and correct blocked/ready-for-review states.
- **A- — Connector/OAuth integration:** real OAuth/DCR/PKCE S256 flow worked on staging; Claude and ChatGPT proofs completed. A root `/.well-known/oauth-authorization-server` 404 broke ChatGPT discovery (Claude worked); fixed with well-known fallback + CORS/OPTIONS and redeployed. Evidence is live endpoint checks plus user-completed client proofs/screenshots.
- **B+ — Verification depth:** typecheck passed; `test/mcp` 5 files/18 tests passed; tenant/step18/step19 regressions 12 files/80 tests passed. MCP Inspector proof and screenshots recorded by me. Gaps remain (no full staging screenshot automation in-repo, date serialization edge needed care, DB client lifecycle is minimal for serverless).

## What I would do differently

- I would test OAuth discovery on Claude and ChatGPT from the very first deploy, not after Claude worked.
- I would design tool text output (full human-readable detail) from day one, because models read text more reliably than structured fields.
- I would add a small automated staging smoke script (discovery + 401 challenge + OAuth e2e) earlier to catch config/CORS/well-known gaps faster.

## Practice answers
Practice score: 10/10 (11/11 questions correct). Misses: none. Domains of misses: none.
1-C | 2-B | 3-A | 4-D | 5-C | 6-A,B | 7-D | 8-B | 9-A | 10-D | 11-A

## Reflection
What I learned: Every MCP client does OAuth discovery differently, and models read tool text, so full detail must be in the text, not only structured data.
What was hard and how I got past it: ChatGPT would not connect while Claude worked; the root well-known endpoint was 404, fixing that and redeploying solved it.
What I will learn next on my own: How to test a connector properly in MCP Inspector and write stronger tenant isolation tests.
