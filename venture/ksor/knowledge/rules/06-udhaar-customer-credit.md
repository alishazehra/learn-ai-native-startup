---
type: Policy
title: "Udhaar customer credit given"
description: "Record goods given on udhaar as customer credit, not cash sale."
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

Udhaar given means no cash received yet. Record it as customer credit, not as cash sale.

## Example (anonymized)

If a customer takes goods worth 2,000 and will pay later, record as udhaar/customer credit (amount 2,000, customer note) not as cash received.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
