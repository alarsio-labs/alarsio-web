---
name: autopilot
description: Use when the user says "autopilot" or asks Claude to finish a task end to end without asking in between, including branch, commit, push, PR and merge.
---

# Autopilot: finish the task, no questions

The user's prompt is the approval. Do the whole job, then report once.

## Allowed without asking
Branch from latest `main`, edit, test, commit, push, open the PR, add reviewers
(`Nikhil04-ai`, `Anuradhatiwari01`), and merge with `gh pr merge --admin --merge`.
Stacked PRs: merge the base first, retarget the children.

## Steps
1. `git checkout main && git pull`, then a branch named by the repo convention. Do not touch other sessions' uncommitted files.
2. Read the spec or prompt once. Plan silently. Do not stop for plan approval.
3. Code the smallest change. Add or update tests. Follow `CLAUDE.md` rules.
4. Run the gates the diff needs (`typecheck`, `lint`, `test`; `test:db` if a migration changed, after `docker info`).
5. Stage files by name. Commit in imperative mood, no AI attribution lines.
6. Push, open the PR, add reviewers, merge when the required checks are green or pending only on Vercel.
7. Final answer: PR link, merge result, what is not verified. Short.

## Never, even in autopilot
- Force push, `rm -rf`, reading `.env*`, secrets in git, `service_role` in app code.
- Editing a merged migration, or writing outside the task's module.
- Disabling a hook, test or check to get past it.
- Merging a PR you did not open in this task.

## When something fails
- Try one different fix, at most two attempts in total. Never repeat the same failing command.
- Still failing: stop. Leave the work committed on the branch, do not merge, and report the exact error, what you tried, and the one decision needed.
- Ask only if blocked by missing access or a possible irreversible data loss. Otherwise pick the sensible default and say so in the final answer.
