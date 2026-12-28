---
type: Policy
title: "Owner drawing"
description: "Record money taken by owner as owner drawing, not business expense."
status: stable
ksor:
  audience: [ai-worker, reviewer]
  owner: human:expert
  approval: { by: "human:expert", at: 2026-12-28T22:54:14Z }
sources:
  - id: src-expert
    resource: "human:expert (founding partner, 7 years experience), 2026-12-28T00:00:00Z"
    title: "Founding partner judgment (draft, awaiting approval)"
generated: { by: "opencode/iceman-free", at: 2026-12-28T22:54:14Z }
---

## Rule

Owner drawing is not an operating expense. Record money taken by owner for personal use as owner drawing/owner personal.

## Example (anonymized)

"OWNER CASH WITHDRAW 10,000" for personal use is owner drawing/owner personal, not a shop expense.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
