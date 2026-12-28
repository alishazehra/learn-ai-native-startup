---
type: Policy
title: "Month close cutoff 5th working day"
description: "Close the month by the 5th working day using only supported records."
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

Close the month by the 5th working day. Use only supported records. Do not guess missing items; unclear items stay marked unclear.

## Example (anonymized)

For March books, gather bank lines/bills, clear unclear items, and close by the 5th working day of April. Items still unclear stay marked unclear.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
