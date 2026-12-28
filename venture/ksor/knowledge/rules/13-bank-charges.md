---
type: Policy
title: "Bank charges"
description: "Record bank fees as bank charges, not sales or purchases."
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

Bank fees are charges, not income and not a purchase. Record as bank charges. If no bank-charges category is set, mark unclear and ask owner before posting.

## Example (anonymized)

Bank line "BANK SMS FEE 150 DR" is a bank charge. Do not post as Sales.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
