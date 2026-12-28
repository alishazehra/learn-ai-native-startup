---
type: Policy
title: "Supplier payment vs purchase"
description: "Tell apart paying a supplier from a new purchase."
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

A payment settles an old due; a purchase is a new cost. Do not count both as a new expense.

## Example (anonymized)

A bank line "PAYMENT TO ABC WHOLESALE 20,000" after an earlier unpaid bill is a supplier payment; a new bill the same day is a purchase.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
