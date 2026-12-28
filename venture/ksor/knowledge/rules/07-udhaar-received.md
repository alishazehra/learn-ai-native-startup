---
type: Policy
title: "Udhaar received"
description: "Record udhaar received as collection against customer credit, not new sales."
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

Udhaar received is collection against customer credit, not a new sale.

## Example (anonymized)

If the same customer pays 2,000 later, record cash/bank received and reduce that customer credit. Do not record as new sales.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
