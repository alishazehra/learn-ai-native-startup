# Review of `match.ts`

Reviewed `match.ts` against `SPEC.md` and `match.test.ts` as a strict senior engineer. The founder then reviewed the findings and decided to fix findings 1 and 2. Those two fixes are implemented; findings 3-7 remain known limits.

## Founder review decisions

My review caught the reference-fallback mistake (original finding 1) and the invalid-date rollover (original finding 2). I decided:

- If the bank line has a non-empty reference, only a transaction with that same reference can match. Never fall back to a different reference. If none shares it, return `no_match`. Amount, currency and the 3-day rule must still hold.
- Validate dates strictly so an invalid calendar date such as `"2026-02-30"` returns `no_match` and never rolls over to March.

Both rules are in `SPEC.md` and `match.ts`. Tests 9 and 10 now protect them, and tests 1-8 were not changed. The other findings stay as known limits below.

## Checklist

### Does the code do only what the spec says?

Yes. It requires exact amount, exact currency, and a date within 3 days either way. When the bank line has a non-empty reference, it requires the same reference and never falls back to a different one. It validates `YYYY-MM-DD` dates strictly before comparing them. It returns `matched` for one match, `ambiguous` with all matching ids for more than one, and `no_match` for none. It has no split-payment logic, so two transactions adding up to the bank line return `no_match`.

### Is any spec case untested?

All ten enumerated cases have one test each and all pass:

| Spec case | Test | Result |
| --- | --- | --- |
| 1. Normal match | `(1) normal match` | Passes |
| 2. No match, amount matches nothing | `(2) no match` | Passes |
| 3. Two possible matches, ambiguous | `(3) two possible matches` | Passes |
| 4. Split payment | `(4) split payment` | Passes |
| 5. Refund | `(5) refund` | Passes |
| 6. Other currency | `(6) other currency` | Passes |
| 7. Date too far | `(7) date too far` | Passes |
| 8. Reference wins | `(8) reference wins` | Passes |
| 9. Reference mismatch | `(9) reference mismatch` | Passes |
| 10. Invalid date | `(10) invalid date` | Passes |

Rules and edge cases still untested: the exact ±3-day boundary, duplicate references, an empty transactions list, amount 0, a matching reference with a different amount (case 6 covers a matching reference with a different currency), and a huge list. These are in findings 3-7 below.

### Edge cases asked about

- **Empty transactions list:** returns `{ status: "no_match" }` with no crash. Untested.
- **Invalid date:** `parseDate` checks the `YYYY-MM-DD` shape, parses it in UTC, and checks that converting the result back to an ISO date gives the same string (lines 24-36). An unparseable date or a rolled-over calendar date such as `"2026-02-30"` returns `null`, so the transaction is not a candidate and the result is `no_match`. Tested for the bank line by test 10. An invalid transaction date uses the same check but has no separate test.
- **Amount 0:** `0 === 0` is true, so with the same currency, date within 3 days, and matching reference rules, a zero bank line matches a zero transaction. Two zero transactions return `ambiguous`. The spec does not forbid zero, so this follows the stated rules. Untested.
- **Duplicate reference:** if two eligible transactions share the bank line's reference, both stay candidates and the code returns `ambiguous` with both ids rather than guessing. Untested. If two eligible transactions also share the same `id`, the ambiguous `transactionIds` array contains that id twice.
- **Reference matches but amount or currency differs:** amount, currency, reference, and date are all candidate requirements (lines 52-59), so a reference match can never override a different amount, currency, or out-of-range date. Alone it returns `no_match`. Case 6 covers a matching reference with a different currency; case 9 covers a different reference with the same amount. A matching reference with a different amount is untested.
- **Huge list:** `transactions.filter` scans the list once and allocates a candidate array. Time is O(n); memory is O(n) for candidates and O(k) for ambiguous ids. There is no limit, chunking, or streaming, so a very large list blocks synchronously and uses memory in proportion to its size. No stress test.
- **Amount equality:** comparison is exact JavaScript number equality (line 54). Computed floating-point values can differ slightly (for example, `0.1 + 0.2 !== 0.3`) and then fail to match. The spec says `number` and does not ask for rounding or decimal handling. Untested.

### Is there anything I cannot explain?

No. Every line of `match.ts` has a clear purpose, and the reference and date rules now match the founder's decisions.

## Findings

### Resolved by founder review

1. **Resolved (originally High) - A non-empty bank reference could be ignored when no candidate matched it.** The original code fell back to all eligible candidates if none shared the reference; a bank line referenced `"R-1"` matched a transaction referenced `"R-2"`. My review caught this, and I decided a non-empty bank reference must match exactly and never fall back. `match.ts` now includes the reference condition in the candidate filter (lines 56-57), and test 9 protects it.
2. **Resolved (originally High) - Invalid calendar dates could silently roll over and match the wrong date.** The original `Date.parse` accepted `"2026-02-30"` as `2026-03-02`, so it matched a March 2 transaction. I decided invalid dates must return `no_match`. `parseDate` now requires an exact `YYYY-MM-DD` round trip (lines 24-36), and test 10 protects it.

### Known limits (unchanged, ranked by customer harm)

3. **Medium - The ±3-day rule has no boundary test.** Tests cover 0 days apart and 10 days apart only. The code currently includes exactly 3 days and excludes 4 days, which matches the spec, but no committed test protects that boundary.
4. **Medium - Several rule edges outside the ten cases have no tests.** Duplicate references return `ambiguous`, an empty list returns `no_match`, a zero amount matches a zero transaction, a matching reference with a differing amount returns `no_match`, and duplicate transaction ids can produce duplicate ids in an ambiguous result. These behaviours could regress without a failing test.
5. **Low to medium - Very large transaction lists have no scale guard or test.** The code scans the entire list synchronously and allocates candidate arrays. Normal bank-line batches are small, but a huge list blocks the caller and uses linear memory with no limit.
6. **Low - Duplicate transaction ids can produce duplicate ids in an ambiguous result.** Nothing prevents two eligible transactions from having the same `id`; `ambiguous` returns `["dup", "dup"]`, which could confuse a caller that treats ids as unique. The spec only says `id` is a string, not that it is unique.
7. **Low - Zero amounts and floating-point amounts have no explicit policy.** Zero matches zero under the current rules, and exact number equality can reject mathematically equal computed decimals that differ in floating-point representation. Both follow the literal spec and are not bugs against the current cases, but they are untested business rules a bookkeeping customer could rely on.
