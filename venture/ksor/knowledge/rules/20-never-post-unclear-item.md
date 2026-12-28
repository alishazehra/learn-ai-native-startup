---
type: Policy
title: "Never post unclear item ask owner"
description: "Never post an unclear item; ask the owner."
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

When unsure, stop and ask. Never post an unclear item. Ask the owner.

## Example (anonymized)

If a line says "TRANSFER 15,000" with no detail, do not post it. Mark unclear and ask the owner.

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
