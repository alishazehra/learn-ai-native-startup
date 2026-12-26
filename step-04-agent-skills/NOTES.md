Done when: venture/skills has interview-debrief and business-or-personal, each SKILL.md + TESTS.md, each loads for 3 inputs and not the look-alike, one missed input recorded with rewritten description, every expert rule has example + source marked draft to verify.

## What I built

I built two skills under `venture/skills/`:

- `interview-debrief`: `SKILL.md` (37 lines) and `TESTS.md`. It turns anonymized customer interview notes into `Confirmed`, `Challenged` and `Surprised` lists, each point with a quote under 15 words and the question that was asked, and ends with `Ask next time`. It uses `[name]` and `[company]` instead of real names and companies.
- `business-or-personal`: `SKILL.md` (52 lines) and `TESTS.md`. It has six decision rules and five made-up bakery examples (flour, family groceries, phone half used for orders, new oven, child's school fees), plus the draft and source lines.
- I copied both skill folders exactly as they are into `.claude/skills/` and `.agents/skills/` at the repo root. SHA-256 hashes matched for all four files in both locations.

## Description failures and fixes

Each `TESTS.md` has 4 inputs: 3 that should load the skill and 1 look-alike that should not. In each skill the look-alike failed against my first description.

- **interview-debrief failed input:** "Write five customer interview questions for a bakery about late invoice payments."
    - Old description: "Use when working with customer interview notes, interview questions, or customer debriefs."
    - Why it failed: it included "interview questions", so the skill loaded for a request to write questions. Re-test after the rewrite: did not load. Final tests: 4/4 pass.
    - New description in `SKILL.md`: "Use when turning anonymized customer interview notes into a debrief. Do not use for writing interview questions, sales calls, or meeting minutes."
- **business-or-personal failed input:** "Prepare my bakery's tax filing, choose the account categories, and set up payroll."
    - Old description: "Use when classifying any transaction or answering business finance, tax, or payroll questions."
    - Why it failed: it covered tax and payroll questions, so the skill loaded for excluded work. Re-test after the rewrite: did not load. Final tests: 4/4 pass.
    - New description in `SKILL.md`: "Use when deciding if a transaction is a business expense or the owner's personal spending. Do not use for tax filing, choosing account categories, or payroll."

## Fresh session tests

I ran 4 inputs myself in fresh Claude sessions inside the repo, without naming any skill.

- **interview-debrief input:** anonymized notes, sales written in a notebook every night, no app because apps are too complicated for staff. Skill loaded. Output was Confirmed, Challenged and Surprised, each point with a quote and the question asked. Pass.
- **Look-alike:** "Write five customer interview questions for a bakery about late payments." Skill did not load. Pass.
- **business-or-personal input:** "Bakery owner paid Rs 8,000 from the business account for his daughter's school fees. Business expense or personal?" Skill loaded. Decision was personal spending, drawings, with the rule and the draft line. Pass.
- **Look-alike:** "Prepare my bakery's tax filing and set up payroll." Skill did not load. Pass.
- My first attempt ran outside the repo, where no skill loaded and the debrief came back generic, with no Confirmed, Challenged or Surprised lists. That taught me skills only load when the session is opened in the repo, where `.claude/skills/` is.

## Expert honesty

I have no human expert yet. The AI expert drafted the six rules in `business-or-personal`. Every rule is marked `draft: verify against [source].` with the sources Pakistan Income Tax Ordinance 2001 section 20, IAS 1, and standard bookkeeping practice. None is verified, approved or final, and a human expert still has to check each rule. All examples and test inputs are made up; no real customer data is used. Real interview notes come in Step 12, and I will run the debrief skill again on those.

## Key concepts in my words

- **Skill:** a folder with a `SKILL.md` that tells the AI how to do one kind of task, plus tests that prove it.
- **Description:** the frontmatter line that says when to load the skill and which look-alikes to refuse.
- **Progressive disclosure:** showing the short description first and loading the full instructions only when the task matches.
- **Expert skill:** a skill that turns an expert's rules, sources and examples into a repeatable checklist.
- **Trust decision:** deciding whether the skill's answer needs a human expert or primary-source check before I rely on it.

## Dr. Gilsdorf grades

AI-graded, not a person. Unsupported claims: 0.

| Area | Grade | Evidence |
| --- | --- | --- |
| Correctness | 9/10 | Exact required frontmatter descriptions; 37 and 52 lines, under the limits; required sections, six rules and five examples present; each `TESTS.md` records the first description failure and 4/4 pass after the rewrite; 4 fresh-session tests run by me, all behaving as expected. |
| Safety and privacy | 10/10 | No real names, companies or contact details; placeholders `[name]` and `[company]` replace them; all five bakery examples are made up; no customer data and no `.env` read. |
| Clarity | 9/10 | Short instructions, explicit output formats, separate use/do-not-use descriptions, and old/new descriptions recorded with re-test results. |

## Practice questions

- **Score:** 9 / 11.
- **My final answers:** 1D 2B 3C 4AB 5C 6D 7A 8B 9A 10B 11D.
- I answered all questions myself.
- **Missed:** Q8 - order: write skill, expert checks, test, fix description. Q9 - move task procedures from standing instructions into skills.

## What I would do differently

- Write the look-alike negative input first, before drafting the skill description.
- Keep every failed input and the exact description rewrite in `TESTS.md` so the reason for the change is easy to see.
- Ask a human expert or a primary-source checker to review the six business rules before relying on them.

## Reflection

- **What I learned:** a skill works only when its description picks the right requests, refuses look-alikes, and its short instructions and tests produce the same trusted output every time.
- **What was hard, and how I got past it:** writing descriptions narrow enough to reject look-alikes while still loading for real debriefs and expense decisions; the failed inputs showed where my first descriptions were too broad. My first fresh-session test also ran outside the repo, so no skill loaded; running it inside the repo fixed it.
- **What I will learn next on my own:** I will run both skills on real anonymized inputs when I have them, and have a human expert check the business rules.
