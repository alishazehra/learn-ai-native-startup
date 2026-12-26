Done when: my match-bank-line spec and failing tests are committed before any code, match.ts passes every test without any test being changed, and REVIEW.md names one real mistake my review caught.

## What I built

I built `venture/toolkit/match-bank-line/` with:

- `SPEC.md` with 10 cases;
- `match.test.ts` with one test per case;
- `match.ts` with `matchBankLine`;
- `REVIEW.md` with the checklist answers, ranked findings and known limits;
- the project files needed to run it: `package.json`, `package-lock.json`, `tsconfig.json` and `vitest.config.ts`.

## Tests came first

- I wrote the spec and the first 8 tests before `match.ts` existed. Running `npm test` then failed all 8 tests with `Cannot find module '/match' imported from .../match.test.ts`. Test Files: 1 failed; Tests: 8 failed (8).
- I had `match.ts` written after that, and all 8 tests passed without changing any of the 8 tests: Tests 8 passed (8). `npm run typecheck` passed.
- Later I decided to add tests 9 and 10. I added them to `match.test.ts` and ran `npm test` before fixing the code: Tests 2 failed | 8 passed (10). Test 9 expected `no_match` and received `matched` with `txn-9`; test 10 expected `no_match` and received `matched` with `txn-10`.
- After the fixes, `npm test` passed all 10 tests (Tests 10 passed (10)) and `npm run typecheck` passed.
- Git evidence at this final check: `git log --all -- venture/toolkit/match-bank-line` returned no commits, and `git status --short -uall -- venture/toolkit/match-bank-line` listed every file in the folder as untracked (`??`). I did not commit anything, so the "committed before any code" part of the Done when sentence is not yet confirmed by git history; the failing run recorded above is the evidence that the 8 tests existed and failed before `match.ts` was written.

## The mistake my review caught

- The first `match.ts` let a non-empty bank reference be ignored when no eligible transaction shared it: it fell back to matching a transaction with a different reference. A probe showed bank reference `"R-1"` matched transaction reference `"R-2"`. My decision: if the bank line has a non-empty reference, only a transaction with that same reference can match; never fall back to a different reference; if none shares it, return `no_match`. Amount, currency and the 3-day rule must still hold. I added that rule and case 9 to `SPEC.md`; test 9 failed before the fix and passes now.
- The first `match.ts` also used JavaScript date parsing directly, so the invalid date `"2026-02-30"` rolled over to March 2 and matched a March 2 transaction. My decision: validate dates strictly so an invalid calendar date returns `no_match` and never rolls over. I added case 10 to `SPEC.md`; test 10 failed before the fix and passes now.

Both decisions are recorded in `REVIEW.md`. The review also left these known limits open.

## Known limits left open

- The exact ±3-day boundary is untested.
- Duplicate references are untested.
- An empty transactions list is untested.
- Amount 0 is untested.
- Huge lists have no scale guard or test.
- Duplicate transaction ids can appear twice in an ambiguous result.
- Floating-point amounts use exact number equality and are untested.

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

## Reflection

- **What I learned:** the spec and tests are my protection because the agent writes most of the code.
- **What was hard, and how I got past it:** deciding the reference rule was hard because the spec had not said it; the review found the gap and I decided.
- **What I will learn next on my own:** I will learn to read `match.ts` line by line until I can explain every part.

## Done when check

- `SPEC.md` and `match.test.ts` exist with 10 cases and 10 tests.
- The first 8 tests failed before `match.ts` existed, then all 8 passed without changing them. Tests 9 and 10 were added by my decision, both failed first, and all 10 pass after the fixes. `npm run typecheck` passes.
- `REVIEW.md` names the reference-fallback mistake my review caught and records my decision and the tests that now protect it.
- **Still to confirm:** the Step 3 files are untracked in git and have no commit yet in this working copy, so the "committed before any code" condition is not yet verified. Everything else in the Done when sentence is met.
