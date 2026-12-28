---
type: Policy
title: "Missing bill mark unclear"
description: "If a bill or receipt is missing, mark the item unclear and ask owner."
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

Missing evidence means unclear, not guessed. If a bill/receipt is missing, mark the item unclear and ask the owner.

## Example (anonymized)

Bank line "CASH WITHDRAW 9,000" with no bill or note: mark unclear, ask owner what it was for, do not guess.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
