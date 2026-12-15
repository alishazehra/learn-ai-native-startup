
# Step 1: Your Founder Workspace
**Done when**: venture/ folder exists, CLAUDE.md under 50 lines, decision log has first entry, founder-bio.md exists, and I can explain fork/clone/diff/commit/push in my own words.

## What I decided

Company working name **Ledger Desk**: bookkeeping and monthly close for small businesses and retailers.

## What permissions I set

OpenCode can read, edit, run tests, delete, install and deploy without asking (configured in `opencode.json` at the repo root). Reading `.env` files still asks, so a secret is never read silently. It can **never** `git commit`, `git push` or `git tag`: those are denied in any form, and I do them myself in GitHub Desktop.

## What I learned

A **fork** is my own copy of this repo on GitHub, where all my work goes, while the academy's original stays untouched.
A **clone** is that fork downloaded to my computer as a folder I open in OpenCode and GitHub Desktop.
A **diff** is the line-by-line view of what changed, shown before anything is saved, so I can read it and discard what I don't want.
A **commit** is a saved snapshot I make with a message, only after reading the diff, like a checkpoint in the history.
A **push** uploads my commits (and tags) from my computer to my fork on GitHub; until then the work exists only on my machine.

## What is still unclear

Whether `opencode.json` belongs in the repo or in my global config so every project gets the same rules.
How a founding pair shares one fork with branches and pull requests in practice.

## Next step

Step 2

## Reflection

What was hardest? Understanding fork, clone, diff, commit, push for the first time and setting permissions so OpenCode never commits or pushes without me.

What will I do differently in Step 2? I will read the README first, keep notes short, and check the diff in GitHub Desktop before every commit.
