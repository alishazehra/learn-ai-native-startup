---
type: Policy
title: "Refund return"
description: "Record a refund or return as an adjustment, not new income or expense."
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

A refund/return reverses or adjusts the original entry. The original transaction must remain traceable. Refund or return must have supporting documentation. Keep audit trail. Do not record it as new income or a new purchase.

## Example (anonymized)

Customer returns goods and gets 500 back: record as refund/return against the original sales entry, keep the original traceable, and keep supporting documentation. Supplier refunds 1,000: reduce the related expense, keep the original traceable, not new income.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Clarified and approved on written WhatsApp say-so (2026-12-28). No law or tax rule invented; tax is out of scope.
