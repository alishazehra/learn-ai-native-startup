# Step 1: Your Founder Workspace — Notes

**Done when:** venture/ folder exists, CLAUDE.md under 50 lines, decision log has first entry, founder-bio.md exists, and I can explain fork/clone/diff/commit/push in my own words.

## Least access: what my coding agent may do

Set in `opencode.json` at the repo root. I can use both Codex and Claude/OpenCode as coding agents; the same rules apply.

- **Without asking:** read files, edit files, run tests, `git status`, `git diff`, `git log`.
- **Must ask me first:** deleting (`rm`, `rmdir`, `rimraf`, `unlink`, `find -delete`, `git rm`, `git clean`), installing (any install command), deploying (any deploy command), and reading `.env` files. Editing `.env` files is denied; `.env.example` is allowed.
- **Never:** `git commit`, `git push` and `git tag` in any form. I do them myself in GitHub Desktop.
- **Tested:** `git status` was allowed. `git commit --dry-run`, `git push --dry-run origin main` and `git tag -l` were all denied. `rm this-file-does-not-exist.txt` asked me first in a normal session and I rejected it. In an earlier auto-approve session ask rules did not pause, so I do not use auto-approve mode.

## What I decided

Company working name **Ledger Desk**: bookkeeping and monthly close for small businesses and retailers.

## What I did

- Forked the academy repo and cloned my fork to my computer.
- Opened the folder in my coding agent and GitHub Desktop.
- Set least access in `opencode.json` (above).
- Created the company folder: `venture/CLAUDE.md` (27 lines), `venture/AGENTS.md`, `venture/docs/decision-log.md` with its first dated decision on 2026-12-15 to build the venture on Ledger Desk, `venture/evidence/.gitkeep`, and `venture/founder-bio.md`.
- Held the co-founder interview: ten questions about the problem, who has it, why me, what I don't know yet and what scares me. My five-line summary and the three biggest unknowns are in `venture/docs/decision-log.md`.

## What I learned

A **fork** is my own copy of this repo on GitHub, where all my work goes, while the academy's original stays untouched.
A **clone** is that fork downloaded to my computer as a folder I open in my coding agent and GitHub Desktop.
A **diff** is the line-by-line view of what changed, shown before anything is saved, so I can read it and discard what I don't want.
A **commit** is a saved snapshot I make with a message, only after reading the diff, like a checkpoint in the history.
A **push** uploads my commits (and tags) from my computer to my fork on GitHub; until then the work exists only on my machine.

## My four-part brief for the founder bio

- **Outcome:** Show a qualified accountant why they can trust me to build Ledger Desk with them. Done when an accountant who reads it knows what I bring, what I haven't done yet, and what I'd ask of them.
- **Context:** The reader is a qualified accountant or CA who I hope will review and approve Ledger Desk's accounting rules, profit calculations and financial reports.
- **Format:** One page, 4 to 5 sections, in `venture/founder-bio.md`.
- **Constraints:** No contact details, plain simple English, never invent an achievement, honest about what I haven't done yet: I have not interviewed shopkeepers yet, not validated willingness to pay, and not built and tested a complete product. I bring Agentic AI and full-stack development and I am still learning practical accounting.

## Dr. Gilsdorf grades for my founder bio

One AI grader scored each version out of 10. No real accountant gave these grades. A claim about me that my answers don't support counts as a failed check, whatever the grade.

| Version | Clear | Specific | Honest | Unsupported claims |
| --- | --- | --- | --- | --- |
| Draft | 8 | 5 | 7 | 0 |
| Round 1 | 8.5 | 8 | 9 | 0 |
| Round 2 | 9 | 8 | 9 | 0 |
| Round 3 | 9 | 8.5 | 9 | 0 |

**Evidence behind the grades:**
- **Clear:** Short, plain sentences. Round 2 explained "AI-native" as building with AI as my co-founder, and "monthly close" in plain words.
- **Specific:** Names clothing retailers, WhatsApp and receipt photos, Rs. 500-1,000 per month, and my Agentic AI and full-stack skills. Round 3 added my bar for useful: at month-end the retailer can see profit, who owes them money, and who they must pay.
- **Honest:** Its own "What I haven't done yet" section: no shopkeeper interviews, no validated willingness to pay, no complete product tested, still learning practical accounting.

**What changed:**
- **Round 1:** Added "What I bring", named the first customer and today's scattered records, added "What I haven't done yet", and added what I would ask of an accountant. No achievement was invented.
- **Round 2:** Explained "AI-native" and "monthly close" in plain words for an accountant.
- **Round 3:** Split long sentences and added my bar for useful.

**Open gaps (still below 9.5, recorded here as the method allows):**
- Specific is 8.5 because I have no real shopkeeper interview evidence yet. That comes from interviewing real retailers, not from rewriting.

## End-of-step check

One AI auditor checked this step against the README checklist item by item. It was an AI, not a person.

| Round | Correctness | Safety and privacy | Clarity |
| --- | --- | --- | --- |
| 1 (before fixes) | 7 | 7.5 | 8 |
| 2 (after fixes) | 9 | 9 | 9 |

**What changed after round 1:**
- Permissions fixed: delete, install and deploy now ask me first. Before, they ran without asking.
- Ask rules tested in a normal session. In auto-approve mode they did not pause, so I do not use auto-approve mode.
- Practice questions answered by me: 10 out of 11, with my answers recorded.
- Co-founder interview summary and three biggest unknowns added to the decision log.
- Founder bio improved in three graded rounds, with no unsupported claims.

**Still open:**
- Only I can do these: read every line of the diff in GitHub Desktop, commit, tag `step-01-done`, and push.
- No real shopkeeper evidence yet, and no real accountant has checked Ledger Desk's rules yet.
## Practice questions

**Score: 10 out of 11.** I answered on my own, without AI, before opening the answers.

- **My answers:** 1. B, 2. D, 3. A, 4. B & C, 5. A, 6. B, 7. C, 8. B, 9. C, 10. D, 11. A
- **Right:** 1, 2, 3, 5, 6, 7, 8, 9, 10 and 11.
- **Missed:** 4 (I chose B and C; the key is C and D: ask for evidence behind each grade and check every figure against its source, and have another company's AI review it independently).
- **Domain of my miss:** Domain 1, The AI-Native Founder's Toolkit (objective 1.1, Working with an AI Teammate Under Human Control). To re-read: this step's Key concepts section.

## What is still unclear

Whether `opencode.json` belongs in the repo or in my global config so every project gets the same rules.
How a founding pair shares one fork with branches and pull requests in practice.

## What I would do differently

I will read the README first, keep notes short, and check the diff in GitHub Desktop before every commit.

## Next step

Step 2

## Reflection

- **What I learned:** fork, clone, diff, commit and push, and setting permissions so my coding agent never commits or pushes without me.
- **What was hard, and how I got past it:** Understanding fork, clone, diff, commit, push for the first time and setting permissions.
- **What I will learn next on my own:** Step 2, how AI workers work.
