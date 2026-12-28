---
type: Policy
title: "Loan installment split"
description: "Do not post a full loan installment as one expense without principal/interest split."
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

A loan installment may include principal and interest. Principal reduces loan liability. Interest is expense. Do not estimate either without a loan statement or supporting evidence. Mark unclear and ask owner for the split/supporting evidence.

## Example (anonymized)

Bank line "LOAN INSTALLMENT 30,000" includes principal and interest; mark unclear and ask owner for the loan statement/split before posting. Do not estimate principal or interest.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Clarified and approved on written WhatsApp say-so (2026-12-28). No law or tax rule invented; tax is out of scope.
