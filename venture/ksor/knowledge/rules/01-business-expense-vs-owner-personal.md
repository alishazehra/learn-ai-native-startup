---
type: Policy
title: "Business expense vs owner personal"
description: "Decide if a cost is a business expense or the owner's personal spending."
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

Owner personal spending must not be posted as a shop business expense. Only business costs for the shop go to business expense categories.

## Example (anonymized)

If the bank line is "FLOUR MILL SUPPLIES 12,000" for shop stock, record as business expense (Ingredients / 5100). If it is "OWNER PERSONAL COFFEE 890", mark as owner personal / not a business expense (do not post to shop expense).

## Source

Founding partner (expert accountant, 7 years experience) judgment. Draft awaiting his approval. No law or tax rule invented; tax is out of scope.
