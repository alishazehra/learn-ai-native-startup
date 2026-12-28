---
type: Policy
title: "Bank line match to bill"
description: "Match a bank line to a bill before posting when a bill exists."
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

If a bank line and a bill match, use the bill details and record the match before posting.

## Example (anonymized)

Bank line "FLOUR MILL 12,000 DR" matches a flour bill for 12,000 on the same date; record as Ingredients (5100) and note the match.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
