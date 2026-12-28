---
type: Policy
title: "Duplicate bill"
description: "Do not post the same bill twice."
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

Check date, amount, supplier, and bill number before posting. Do not post the same bill twice.

## Example (anonymized)

If two photos show the same supplier, date, amount, and bill number, keep one record and mark the second as duplicate/unclear.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
