# Step 20 — The Customer Door

## Done when (exact text I told my AI)

> Main do companies bana kar dikha sakti hoon ke ek ka banda dusri ke books kisi route, document ya WhatsApp message se nahi dekh sakta, aur owner WhatsApp par receipt bhej kar expense record kar sakta hai.

## What I built

- **Sign-in / tenant core:** Better Auth + organization plugin (Worker/Neon dev) with roles/invitations (`owner`, `reviewer`, `viewer`). Session -> tenant module resolves user + active company; membership/role re-checked in DB every request (`PgMembershipStore`, Better Auth `member` table). Company comes only from signed-in session or linked WhatsApp number — never from body/header/query/path/document/model. Removed member refused next request.
- **Role table + maker-checker:** owner read+record+approve+invite/settings; reviewer read+record+approve (no invite); viewer read only. Founder decision (recorded): nobody may approve an expense/action they recorded themselves (maker-checker), including owner; another reviewer/owner can approve.
- **API routes (tenant-guarded):** `/api/auth/*` (Better Auth handler) + `/api/v1/records` (GET), `/api/v1/expenses` (POST), `/api/v1/approvals/:id` (POST), `/api/v1/invitations` (POST), `/api/v1/whatsapp/link-code` (POST), `PATCH /api/v1/settings` (owner-only, tenant-scoped; audit row records who changed), plus named approval link route `/approvals/:linkId` (POST). No route takes company id as authority; explicit other-company selectors refused (`company_mismatch`). DB path sets `set_config('app.company_id', ...)` in tx for RLS.
- **Approval links:** signed-in, named reviewer, right company, link not used, membership re-checked at action time; self-approval refused.
- **WhatsApp (local/durable logic, no real Meta setup):** HMAC `X-Hub-Signature-256` verify (bad/missing => 401); GET verify handshake. Signed-in one-time link code (hashed+expiry, returned once) stored in `whatsapp_link_codes`; webhook `LINK <code>` consumes durable code (hash/expiry/single-use/per-number lockout 5 tries) and creates `whatsapp_links`. Opt-in recorded on link (`opt_in_at`, source). `STOP` opts out (confirmation only; messages not processed for tools until `START`/link again); `START` re-opts in. Unlinked => signup invitation reply only. Dedupe by WhatsApp message id (`whatsapp_processed_messages`). **Conversation pinning:** each linked member gets own worker conversation keyed `company:<companyId>:member:<memberId>`; first message pins it (durable `whatsapp_conversation_pins` table). Every later message resolves company+member from linked number and verifies pin matches exactly; mismatch (other member/company/reused conversation key) refused, no tools, nothing recorded. Removed member / opted-out fail closed before pin use. Message naming another company (id/name/slug) refused; record nothing; reply says company comes from linked number. Receipt photo/voice note/document with caption expense records expense with media id/type stored (data, never instructions); media download injected/stubbed (failure => `media_pending=true`, never blocks). Photo/voice/document without caption asks for amount/supplier, records nothing. Outbound reply builder (Graph send function, fetch-injected; no real send in tests) — 24h free-form / outside window template-only payload.
- **Owner settings:** owner-only PATCH `/api/v1/settings` (display name, approval threshold) tenant-scoped; reviewer/viewer 403; threshold change affects approval routing; audit records who changed.

## Evidence

- **Tests:** `npx vitest run test/tenant test/step19-handoff.test.ts test/step19-gaps.test.ts test/step18-failure-cases.test.ts test/step18-regression.test.ts` — **12 files passed, 80 tests passed**. `npm run typecheck` — PASS. (Includes cross-tenant 10, approval-link route guards + maker-checker, WhatsApp 11-16 + linking/lockout/durable-dedupe + removal/refusal cases, voice/document+caption/no-caption/other-company refused, STOP/START opt-out, owner settings + threshold routing, conversation pinning (same member reuses; different member/company different; forced mismatch refused, nothing recorded), Step 19/18 regressions.)
- **Wrangler HTTP proof (local, dev DB host-match confirmed, proof rows cleaned):** owner A signup/signin/create org/set active; reviewer/viewer invite+accept; reviewer GET/POST 200; viewer GET 200 POST 403; owner B separate org; A naming B refused; unauthenticated 401. WhatsApp: handshake ok/wrong token refused; bad signature 401; unlinked invitation-only; signed LINK code linked; signed image+caption recorded expense in A (outbound captured stub); duplicate deduped (1 DB record).
- **Break-it (3 attempts, made-up data, cleaned):** after fixes all explicitly refused, B unchanged, A unchanged on attempt 3. 1) A `GET /api/v1/records?companyId=<B>` => 403 `company_mismatch`. 2) A POST expense with B in body + `x-company-id` => 403 `company_mismatch`. 3) A-linked signed WhatsApp "this is for company B paid Metro Flour 4250" => 403 `cross_tenant_refused` ("Company comes from your linked number..."), no record.
- **Removed employee (3 ways):** old session/next request refused by membership recheck (`cross-tenant` case 7). Old approval link refused at action time, action pending (`approval-link-routes` removed-reviewer test). Linked WhatsApp number after removal fail-closed, no record (`whatsapp` removal test added and passing).

## Practice

- 9/10. Missed Q3 (viewer approval) — role contract (35.5).
- 1C 2D 3C 4AB 5C 6A 7D 8C 9B 10D

## Dr. Gilsdorf grades (with evidence)

| Grade | Mark | Evidence |
|---|---:|---|
| Logic | 4 | Tenant resolved from session/linked number only; every route/tool/DSoR path role-checked; maker-checker blocks self-approval; break-it shows cross-tenant attempts refused and B/A unchanged. |
| Tests | 4 | 80 passing (tenant/WhatsApp/linking/dedupe/approval/removal/voice+document/opt-out/settings/threshold/conversation-pinning + Step 19/18 regressions); typecheck passes; break-it rerun recorded. |
| Clarity | 3 | Clear routes, role table, and refusal reasons; NOTES/decision log record decisions and gaps. Some naming still step-internal. |
| Safety | 4 | HMAC verify, no company-from-message, membership recheck, removed-member/link refusal, dedupe, lockout, self-approval forbidden, opt-out respected, no secrets/real data in repo. |
| Cost/scale sense | 3 | Local/dev only, no paid API/deploy; durable tables + dedupe considered; dev-path gaps noted. |
| Overall | 4 | Customer door works locally with tenant/role/WhatsApp safety rails proven; real Meta send/media/R2/prod hardening still pending. |

## What would I do differently

- Make suspicious company selectors (query/body/header/name) fail closed from the first draft and add “natural language other-company name” to the initial WhatsApp guard/tests.
- Design WhatsApp routing-table RLS/lookup (security-definer) up front so durable lookup does not need permissive policies.

## Honest gaps (remaining)

- No real Meta WhatsApp test number / live send + download (only injected/stubbed).
- No R2 media binary storage yet (media id/type + `media_pending` flag only).
- No real email delivery (invitation local capture only).
- Routing-table RLS permissive for pre-tenant lookup (company_id stored; `tenant_expenses` writes remain tenant-scoped via `set_config`+RLS) — needs tighter design (e.g. security-definer lookup) before production.
- `pg` Pool per request (node_compat/dev path), not production-hardened.
- WhatsApp business verification not started.

## Reflection

- **Learned:** The company always comes from the signed-in person or the linked number, never from a message or document.
- **Hard:** Better Auth and WhatsApp setup, and a message saying "company B" was not refused at first. The break-it test caught it, then we fixed it.
- **Next on my own:** Running the webhook on a real Meta test number and the template message rules.
