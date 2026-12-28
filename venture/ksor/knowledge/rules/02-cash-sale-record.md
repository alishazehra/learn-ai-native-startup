---
type: Policy
title: "Cash sale record"
description: "Record a cash sale with clear amount, date, and what was sold."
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

A cash sale needs a clear amount, date, and what was sold before it is recorded.

## Example (anonymized)

If the owner reports "cash sale bread 3,500 today" with a clear note, record as cash sale under Sales - Bread and Pastries (5500) with the date and note.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
