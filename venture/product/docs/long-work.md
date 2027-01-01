# Long work
## Long tools
| Tool | Task | Backed by | Handle | Fallback |
| --- | --- | --- | --- | --- |
| start_close | Yes | Step 19 Workflow, tenant envelope company/person/request ID | Workflow run ID | get_job_status |

## Events
| Event | When | Payload | Fallback |
| --- | --- | --- | --- |
| close.waiting_for_you | Questions ready for owner | Company ID, close ID, count only, no record contents | Status on step 22 screen |
| close.ready_to_approve | All answered, ready for accountant | Company ID, close ID, no record contents | Status on step 22 screen |

Events publish through a Queue, scoped to the same company only.

## Irreversible actions
| Action | Confirmation question | Built this step |
| --- | --- | --- |
| approve_close | Approve {Month YYYY} for {Company}? This locks the month and answers can no longer be changed. | Yes — two-call confirmation fallback (sealed requestState) |
| reject/send back close | Send {Month YYYY} back for {Company}? Answers reopen for editing. | Listed only |
| delete/void posted entry | Void this posted entry? It stays in history as voided. | Listed only |
| remove member/change role | Remove this person from {Company}? They lose access immediately. | Listed only |
| record_expense / posting a money-impacting record | (not built this step) | Listed only |

Note: the confirmation question is built from the actual company and month. "Demo Traders" / "October 2026" is test data only.

## Authority
- Re-check current membership and role before each consequential Workflow step.
- Stop with a clear reason if the person was removed or demoted mid-run.

## Client support / implementation status (checked)

- **Tasks (real vs fallback):** MCP SDK `@modelcontextprotocol/sdk@1.32.3` includes Tasks protocol types/handlers (`tasks/get`, `tasks/list`, task tool support in `server/mcp.d.ts` / `experimental/tasks`). Our stateless Cloudflare `createMcpHandler` connector does **not** register MCP task protocol handlers; **fallback-only in this product**: `start_close` returns a deterministic task handle at once and `get_job_status` polls status (same company-scoped status). Task status is **derived** from the close/workflow source (DB `tenant_closes` in DB mode; Step 19 store in local mode) — not stored in server memory.
- **Elicitation (real vs fallback):** MCP SDK `@modelcontextprotocol/sdk@1.32.3` supports `elicitation/create` (`Server.elicitInput` / protocol types). Our stateless connector does **not** wire server-initiated elicitation; **fallback-only in this product**: two-call confirmation (`confirmation_required` + sealed `request_state` + `confirmation_code`, then confirmed retry). No in-band elicitation claim.
- **Events:** `close.waiting_for_you` and `close.ready_to_approve` are emitted as sanitized payloads (IDs/count only) via queue publish helper; runtime Queue binding required for delivery (staging Queue + `CONFIRMATION_SEAL_SECRET` to be created; no deploy in this step).
- **Authority:** `runMonthlyClose` accepts an `authorizeStep` verifier and re-checks before each consequential step; the real Cloudflare Workflow (`MonthlyCloseWorkflow`) re-checks membership/role from DB before each consequential step and stops with `stopped_for_authority` + reason.
- Fallback remains status tool/screen when push/Tasks/Elicitation are unavailable.
- Sources (checked): [MCP Tasks](https://modelcontextprotocol.io/specification/draft/basic/utilities/tasks), [MCP Elicitation](https://modelcontextprotocol.io/specification/draft/client/elicitation), [MCP Client matrix](https://modelcontextprotocol.io/extensions/client-matrix), [Connectors in Claude](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector), [Apps in ChatGPT](https://developers.openai.com/apps-sdk/), [Cloudflare Agents MCP handler](https://developers.cloudflare.com/agents/model-context-protocol/mcp-handler-api/), [Cloudflare Workflows](https://developers.cloudflare.com/workflows/).
