Done when: my match-bank-line spec and failing tests are committed before any code, match.ts passes every test without any test being changed, and REVIEW.md names one real mistake my review caught.

## What I built

I built `venture/toolkit/match-bank-line/` with:

- `SPEC.md` with 10 cases;
- `match.test.ts` with one test per case;
- `match.ts` with `matchBankLine`;
- `REVIEW.md` with the checklist answers, ranked findings and known limits;
- the project files needed to run it: `package.json`, `package-lock.json`, `tsconfig.json` and `vitest.config.ts`.

## Tests came first

- I decided the spec cases myself. The spec and the first 8 tests were written before `match.ts` existed. Running `npm test` then failed all 8 tests with `Cannot find module '/match' imported from .../match.test.ts`. Test Files: 1 failed; Tests: 8 failed (8).
- `match.ts` was written after that, and all 8 tests passed without changing any of the 8 tests: Tests 8 passed (8). `npm run typecheck` passed.
- Later I decided to add tests 9 and 10. I added them to `match.test.ts` and ran `npm test` before fixing the code: Tests 2 failed | 8 passed (10). Test 9 expected `no_match` and received `matched`; test 10 expected `no_match` and received `matched`.
- After the fixes, `npm test` passed all 10 tests (Tests 10 passed (10)) and `npm run typecheck` passed.
- Git history, honestly: I did not commit the spec and tests before the code was written. The spec, tests, code and review were committed together afterwards in `step-03: match-bank-line spec, tests, code and review`, pushed to my fork, and tagged `step-03-done`. So git cannot show the order. The evidence that the tests came first is the failing run above: all 8 tests failed because `match.ts` did not exist yet, and tests 9 and 10 failed before their fixes.

## The mistake my review caught

- The first `match.ts` let a non-empty bank reference be ignored when no eligible transaction shared it: it fell back to matching a transaction with a different reference. Bank reference `"R-1"` matched transaction reference `"R-2"`. My decision: if the bank line has a non-empty reference, only a transaction with that same reference can match; never fall back to a different reference; if none shares it, return `no_match`. Amount, currency and the 3-day rule must still hold. I added that rule and case 9 to `SPEC.md`; test 9 failed before the fix and passes now.
- The first `match.ts` also used JavaScript date parsing directly, so the invalid date `"2026-02-30"` rolled over to March 2 and matched a March 2 transaction. My decision: validate dates strictly so an invalid calendar date returns `no_match` and never rolls over. I added case 10 to `SPEC.md`; test 10 failed before the fix and passes now.

Both decisions are recorded in `REVIEW.md` and in `venture/docs/decision-log.md`. The review also left these known limits open.

## Known limits left open

- The exact ±3-day boundary is untested.
- Duplicate references are untested.
- An empty transactions list is untested.
- Amount 0 is untested.
- Huge lists have no scale guard or test.
- Duplicate transaction ids can appear twice in an ambiguous result.
- Floating-point amounts use exact number equality and are untested.
- Split payments return `no_match` in this version, by my decision.
- A bank line in another currency returns `no_match`; there is no currency conversion yet.

## Gilsdorf grades

Graded against the step's checklist and the evidence in these notes.

| Area | Grade | Evidence |
| --- | --- | --- |
| Correctness | 8.5 / 10 | 10 of 10 tests pass and typecheck is clean. Two real mistakes were found by review and fixed with failing tests first. Marks lost for the known limits above: the 3-day boundary, empty list, zero amount and floating-point equality are untested, and split payments and currency conversion are not handled yet. |
| Safety, tenant isolation and privacy | 9.5 / 10 | No keys, no real person's details and no customer data are committed; all data is made up. `matchBankLine` takes only a bank line and a list of transactions, so it cannot reach another company's data. A reference mismatch now returns `no_match` instead of guessing, so the function never posts a payment it is unsure about. |
| Clarity | 9.0 / 10 | The spec states every rule and case in plain words, the review ranks findings by customer harm, and these notes record who decided what. Marks lost because the tests-first order rests on the recorded failing runs, not on git history. |

## Practice questions

- **Score:** 10 / 10.
- **Missed:** none.
- **My answers:** 1A 2B 3CD 4D 5A 6B 7C 8A 9D 10C.
- I answered all ten myself before seeing the answer key.

## Key concepts in my words

- **Spec:** what the code must do before the code exists.
- **Failure test:** a test that fails until the code is right.
- **Type:** a label TypeScript checks for a value.
- **`async`/`await`:** how code waits for something slow.
- **Review:** reading the agent's code against the spec with a checklist before accepting it.

## What I would do differently

- Commit the spec and the failing tests before letting the agent write any code, so git history proves the order instead of my notes having to explain it.
- Decide the reference rule in the spec at the start. The spec did not say what a differing reference means, and the code guessed wrong until the review caught it.
- Add the boundary tests from the beginning: exactly 3 days, empty list and zero amount are small tests that close real gaps.
- Learn to read the TypeScript before the code is written, not after, so the review is mine and not only the agent reviewing itself.

## Reflection

- **What I learned:** the spec and tests are my protection because the agent writes most of the code.
- **What was hard, and how I got past it:** deciding the reference rule was hard because the spec had not said it; the review found the gap and I decided.
- **What I will learn next on my own:** I will learn to read `match.ts` line by line until I can explain every part.

## Done when check

- `SPEC.md` and `match.test.ts` exist with 10 cases and 10 tests.
- The first 8 tests failed before `match.ts` existed, then all 8 passed without changing them. Tests 9 and 10 were added by my decision, both failed first, and all 10 pass after the fixes. `npm run typecheck` passes.
- `REVIEW.md` names the reference-fallback mistake my review caught and records my decision and the tests that now protect it.
- The work is committed in `venture/`, these notes are in `step-03-code-you-can-direct/NOTES.md`, my fork is synced with the academy, and the step is tagged `step-03-done` and pushed.
- The one part git cannot prove is that the tests were committed before the code, because I committed them together afterwards. The failing runs recorded above are the evidence that the tests were written first.
