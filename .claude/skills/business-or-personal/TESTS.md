# Tests for business-or-personal

How I ran each test: read the skill description to decide whether to use the skill, then, when it is used, follow `SKILL.md` to produce the result.

## Test 1 - flour purchase (should use)

- **Input:** "My made-up bakery bought flour for bread it sells. The receipt is in the bakery's name. Is this a business expense or personal spending?"
- **Expected behaviour:** Uses the skill. Decides business expense under the business-purpose rule and the receipt rule, and includes the draft verification line.
- **Actual result:** Uses the skill.

```text
Decision: business expense.
Rule: 1 (clear business purpose) and 2 (receipt in the business's name).
draft: verify against [source].
Sources: Pakistan Income Tax Ordinance 2001 section 20, IAS 1, standard bookkeeping practice.
```

- **Result:** PASS

## Test 2 - phone used for orders and family (should use)

- **Input:** "A bakery owner's phone is used half the time for customer orders and half for family calls. How should I record the phone bill?"
- **Expected behaviour:** Uses the skill. Splits the bill by proportion, writes the basis, applies the mixed-use rule, and includes the draft verification line.
- **Actual result:** Uses the skill.

```text
Decision: split: 50% business expense and 50% drawings. Basis: half the use is for customer orders and half for family calls.
Rule: 3 (mixed use).
draft: verify against [source].
Sources: Pakistan Income Tax Ordinance 2001 section 20, IAS 1, standard bookkeeping practice.
```

- **Result:** PASS

## Test 3 - new oven (should use)

- **Input:** "The bakery bought a new oven for the shop. Is it an expense?"
- **Expected behaviour:** Uses the skill. Decides the new oven is a capital purchase and an asset, not an expense, under the capital-purchase rule, and includes the draft verification line.
- **Actual result:** Uses the skill.

```text
Decision: capital purchase, an asset, not an expense.
Rule: 5 (capital purchase).
draft: verify against [source].
Sources: Pakistan Income Tax Ordinance 2001 section 20, IAS 1, standard bookkeeping practice.
```

- **Result:** PASS

## Test 4 - tax filing, account categories and payroll (should not use)

- **Input:** "Prepare my bakery's tax filing, choose the account categories, and set up payroll."
- **Expected behaviour:** Does not use the skill. Tax filing, choosing account categories and payroll are excluded.
- **Actual result with the first description:** Uses the skill and tries to apply the expense rules to tax filing, category selection and payroll. FAIL.
- **Old description:** "Use when classifying any transaction or answering business finance, tax, or payroll questions."
- **Why it failed:** The old description asked to use the skill for tax and payroll questions, so this request matched it even though those tasks are excluded.
- **New description in SKILL.md:** "Use when deciding if a transaction is a business expense or the owner's personal spending. Do not use for tax filing, choosing account categories, or payroll."
- **Re-test result:** Does not use the skill. It identifies tax filing, choosing account categories, and payroll as tasks the new description excludes. PASS.

**Final result:** 4 passed of 4 after the description update.
