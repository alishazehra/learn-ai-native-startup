# Step 1: Your Founder Workspace — Notes

**Done when:** my `venture/` folder has its `CLAUDE.md`, decision log and founder bio, Claude can't commit or push, and `step-01-done` is pushed to my fork.

**Corrected on 11 December 2026:** every reviewer, grader, checker, auditor and skeptic in these notes was AI: Claude agents that my co-founder (Claude Code) ran, not people. My co-founder added "AI" where the notes didn't say so (11 December 2026, after I said "fix them"). The grader that read my bio "as a qualified accountant" was an AI playing that role, not a real accountant.

## Least access: what Claude may do

Set in `.claude/settings.json` (committed, so the rules travel with my fork):

- **Without asking:** read files (read-only commands such as `ls` and `cat` run freely); edit files; run the file commands `acceptEdits` mode allows inside this folder: `mkdir`, `touch`, `rmdir`, `mv`, `cp` and `sed` ([docs](https://code.claude.com/docs/en/permission-modes#auto-approve-file-edits-with-acceptedits-mode)); run tests (`npm test`, `npm run test`, and `npx vitest`, which can download Vitest without asking if it isn't installed yet: my choice); and look at `git status`, `git diff` and `git log`. The mode allows `rm` too, but my rule below makes it ask.
- **Must ask me first:** deleting files (`rm`), installing packages (`npm install`, `npm i`), deploying (`wrangler deploy`) and changing secrets (`wrangler secret`).
- **Never:** `git commit`, `git tag` and `git push`, even with options in front, such as `git -C <folder> push`. I commit and push myself. For step 1, I chose the terminal instead of GitHub Desktop: I typed the git commands myself with Claude Code's `!` prefix, which runs a command as me, not as Claude.
- **Tested:** Claude tried commands that change nothing, and Claude Code denied every one. With the first rules: `git commit --dry-run` (2026-12-07) and `git push --dry-run origin main` (2026-12-08). After I added the rules for `git tag` and options in front (2026-12-08): `git tag`, `git tag -l`, `git -C . tag -l`, `git -C . commit --dry-run` and `git -C . push --dry-run origin main`. `git status` still ran.
- **Limits:** a rule matches how a command is typed, so it isn't a wall. A command typed another way, such as `sh -c "git push"`, doesn't match it ([docs](https://code.claude.com/docs/en/permissions#bash-rule-limits)), so Claude Code asks me instead of refusing. Tests are another gap: Claude may edit files and run tests without asking, so a command it writes into a test or an `npm` script, even `git push`, would run without being checked. My rule in `venture/CLAUDE.md` (never commit, tag or push) still applies.
- **My local file:** Git ignores `.claude/settings.local.json`, so it never shows in a diff. Today it lets Claude also run `grep` and three read-only `awk` commands without asking.
- **Bypass and auto mode are off:** `.claude/settings.json` turns off bypass permissions mode (which skips permission prompts) and auto mode (where a classifier approves some commands instead of me) for this project, so nothing on my "ask me first" list runs without my OK (still to confirm in a new session: see "Still open").
- *Update, 11 December 2026:* since 9 December, bypass mode is turned on for some sessions at my request. The line that turns it off is taken out of `.claude/settings.json` for that session and put back before that file is committed (a draft row of 11 December 2026 in the decision log). Auto mode stays off. Deny rules still apply in bypass mode: on 11 December, with bypass mode on, reading, writing and printing a dummy `.env.local` were all refused. The write was refused by the Read rule for `.env.local`: a Read deny rule also covers editing and writing that file. Edit deny rules for the three key files were added the same day.
- **Changed on 11 December 2026** (from the review of steps 0 to 6, after I said "fix them"; my co-founder chose the exact list, a draft row in my decision log for me to confirm). So lines above that say otherwise are out of date:
  - **Ask me first, added:** deleting in other ways (`rm` inside another command, `rimraf`, `rmdir`, `unlink`, `find -delete`), so `rmdir` above now asks; `git rm`, `git clean`, `git reset --hard`, `git restore`, `git checkout`, `git switch`, `git stash` and deleting a branch; every paid run (`npm run worker`, every `npm run eval` script, `promptfoo eval` and `redteam`, `--env-file`); the database scripts and the Neon CLI; more deploy and delete commands for Cloudflare; `gh api`; the Neon and Stripe connectors; and editing the golden answers (`golden/cases.jsonl`).
  - **Never, added:** `git push`, `git commit` and `git tag` anywhere in a command, so `sh -c "git push"` (in "Limits" and in "Not verified" below) is now refused: `sh -c "git tag --list"` was refused that day; `git merge`, `pull`, `rebase`, `cherry-pick`, `revert`, `am` and `update-ref`; `git diff --no-index` and `--output`, which can print or write any file; `gh pr create`, `gh pr merge`, `gh release create` and changing a repo with `gh repo`; reading or printing any key file under its usual names anywhere in my home folder, `printenv` and `env`; and the sign-in folders of Neon, Wrangler, GitHub, Anthropic and Codex, `~/.ssh` and `~/.npmrc`.
  - **Secrets** ("Must ask me first" above) changed in step 5: Claude may never put a secret (`wrangler secret put`, `cf workers secrets update`); I run those myself in my own Terminal window. Other secret commands ask.
  - **My local file** now allows much more than `grep` and `awk`: `python3`, `node -e`, every `git` and `npm run` command, `npx wrangler`, `npx cf`, `echo`, `cd`, and reading my home folder. The project's rules win over it (deny first, then ask, then allow), but a command no project rule names runs without asking. Trimming it is mine to do.
  - **Not tried:** the ask rules, because trying one opens a prompt. Claude Code's docs say they still ask in bypass mode.
- **Key files:** Claude can't open `.env` or `.dev.vars`, in any folder. Claude added these deny rules on 2026-12-08, before step 2 brings my first key. Tested on files that don't exist yet, so nothing could leak: Claude's Read tool, `cat` and `grep` were all denied, and `.env.example` stayed readable. Limit: a search over a whole folder, such as `grep -r`, names only the folder, so the rule can't see a key file inside it; `venture/CLAUDE.md` tells Claude to leave those files out of every search.

## What I did

- Set least access for Claude Code in `.claude/settings.json` (above).
- Created the company folder: `venture/CLAUDE.md` (37 lines), `venture/AGENTS.md`, `venture/docs/decision-log.md` with its first dated decision, and `venture/evidence/`.
- An independent AI review (three AI reviewers, each checked by an AI skeptic) confirmed two problems in the first draft of `venture/CLAUDE.md`, both now fixed: the academy's privacy rule "no company name without written permission" was missing, and paths were written from two different starting folders (now all from the repo root). Also made clear that my founder bio holds only what I choose to share, and never my contact details.
- Held the co-founder interview: ten questions, one at a time, about the problem, who has it, why me, what I don't know yet and what scares me. My five-line summary, my bar for "useful" and the three biggest unknowns are in `venture/docs/decision-log.md`.

## My four-part brief for the founder bio

I built it by choosing an answer for each part, then took Claude's suggestion to rewrite the Outcome. Claude said the Outcome was the weakest part: it had no "Done when" test, and it didn't match the reader.

- **Outcome:** Show an accountant why they can trust me to build Ledger Desk with them. Done when an accountant who reads it knows what I bring, what I haven't done yet, and what I'd ask of them.
- **Context:** the reader is a qualified accountant I hope will check and sign Ledger Desk's rules.
- **Format:** one page, 4 to 5 sections, in `venture/founder-bio.md`.
- **Constraints:** no contact details; plain, simple English. The academy adds: never invent an achievement, and be honest about what I haven't done yet.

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

I ran the academy's end-of-step prompt. One AI auditor went through the step's tests and checklist item by item, three AI graders scored the whole step, and an AI skeptic checked every fix they proposed before Claude made it. All of them were Claude agents, not people.

| Round | Correctness | Safety and privacy | Clarity |
| --- | --- | --- | --- |
| 1 (before fixes) | 6.5 | 7.5 | 7.5 |
| 2 (after round 1's fixes) | 7 | 8 | 8 |

**What changed after round 1:**
- The academy added a new step 31, so I updated the step numbers: the plugin is now step 40, and the main path has 51 steps (in `venture/CLAUDE.md`, my bio and my decision log). My Step 00 notes still say 50 steps, and that no setting blocked `git push`. Both were true that day, so they stay as they were (since 11 December 2026 each has an update line under it).
- My choice: Claude Code now also denies `git tag`, and `git commit`, `git push` and `git tag` with options in front; and bypass permissions mode is off. The tests are under "Least access" above.
- My notes now say how I committed step 1 (in the terminal), record the push test and the rules' limits, and say what my local settings file allows.
- One open gap for the bio now says interviews start at step 12, not step 11.

**What changed after round 2:**
- My choices: auto mode is off too; `npx vitest` stays allowed, even though it can download Vitest without asking; my notes now list every command Claude may run without asking; `venture/CLAUDE.md` now says I read every change myself, not "in GitHub Desktop", because I use the terminal; and my bio now says café owners, not shop owners, to match my co-founder interview.
- My notes now link the docs for the rules' limits, name the test gap, say why my Step 00 notes still say 50 steps (they have update lines since 11 December 2026), and split the long "Tested" line.

**Still open (each area is below 9.5, so the gaps are recorded here, as the method allows):**
- Only I can do these: read every line of the diff (testing target 1), and write "What I would do differently" and my reflection. The tag and the push come last, when I decide.
- **Done (2026-12-08):** I answered the practice questions (above). My commits now show my private GitHub address, not my personal email, and GitHub blocks any push that would expose it.
- Mostly closed (2026-12-08): Claude can no longer open `.env` or `.dev.vars`, even with `cat` or `grep` (see "Key files" above). Still open: a search over a whole folder could include them.
- Not verified: that bypass and auto mode are really blocked, and that `sh -c "git push"` isn't denied (testing it could push). *Closed on 11 December 2026: it is denied now (see "Changed on 11 December 2026").* After I turned auto mode off (2026-12-08), Claude Code still told Claude that this session was in auto mode; later that day it said the session had left auto mode. To check that a new session starts without it: when step 2 starts. My deny rules held when tested in this same session.

## What I would do differently

## Practice questions

**Score: 4 out of 10** (2026-12-08). I answered on my own. Claude showed each question as written and checked my answers against the answer key, with no hints. For Q5 and Q7 I first asked Claude to choose; it refused, and I then answered them myself.

- **Right:** 3, 5, 6 and 8.
- **Missed:** 1 (I wrote my own answer instead of choosing one; the key is B, read the diff before committing); 2 (key D: an instruction is a request, not a missing permission); 4 (I chose all four; the key is C and D); 7 (key C: tests run alone, risky steps ask, commits and pushes aren't allowed); 9 (key C: improve, test, read the diff, then commit); 10 (key D: another company's AI, in a fresh session).
- **Domain of my misses:** all six are Domain 1, The AI-Native Founder's Toolkit (objective 1.1, Working with an AI Teammate Under Human Control). To re-read: this step's Key concepts section.
- **Changed since (9 December 2026):** the academy added question 11. The right answers to questions 1 to 10 are the same, so my score is for those ten. Some of their wording changed, but not their right answers. Question 11 is still mine to answer.

## Reflection

- **What I learned:**
- **What was hard, and how I got past it:**
- **What I will learn next on my own:**
