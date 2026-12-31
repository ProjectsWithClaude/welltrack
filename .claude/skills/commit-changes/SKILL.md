---
name: commit-changes
description: Commit the current changes as atomic Conventional Commits. Branches off first if on develop or main, groups changes into logical commits, and checks the staged diff for secrets. Use when asked to commit, or when a step of a task is ready to commit.
---

# Commit Changes

Commit the working tree without asking for confirmation. This doesn't run tests, push or open a pull request; the `git-workflow` skill covers those.

Run the git commands with the Bash tool, not PowerShell: the secret check in `.claude/hooks/validate-commit.sh` only sees Bash. It scans what is already staged when the command starts, so run `git add` and `git commit` as separate calls, never chained.

## Steps

1. See what changed. If the tree is clean, say so and stop.

```bash
git status --short --branch
git diff HEAD
```

`git diff` leaves out untracked files, so read those too.

2. If on `develop` or `main`, create a branch from where you are; uncommitted changes come along. Follow the naming in the `git-workflow` skill, e.g. `feature/1.8-medication-endpoints`, or `docs/<brief-description>` for documentation only.

```bash
git switch -c feature/<task-number>-<brief-description>
```

3. Group the changes into atomic commits, one logical change each. Feature work usually splits into `feat:` (code, with any Prisma schema change and its migration), `test:`, then `docs:` (README, `docs/`, `CLAUDE.md`, `documents/Tasks.md`). A small change can be a single commit. Then do steps 4-6 for each commit.

4. Stage that commit's files by path, and review what is staged.

```bash
git add <paths>
git diff --cached --stat
git diff --cached
```

Don't commit:
- `.env` files or real credentials, including a token pasted into `.mcp.json` (it is tracked and must only hold `${VAR}` references)
- `.claude/settings.local.json`, build output, or debugging leftovers
- changes unrelated to the work; leave them uncommitted and mention them

If something looks like a secret, unstage it and tell the user.

5. Commit, using a heredoc for the message.

```bash
git commit -F - <<'EOM'
type: short imperative summary

Optional body.

Co-Authored-By: <attribution from the session's instructions>
EOM
```

- **type**: `feat` (new feature), `fix` (bug fix), `docs`, `test` or `refactor`. Use `chore` only when none of those fit, such as tooling or dependency updates.
- **scope**: none; this repo writes `feat: add symptom log endpoints`, not `feat(symptom): ...`.
- **summary**: imperative, starts lower-case, no trailing period.
- **body**: only when the reason or the contents aren't clear from the summary.
- **trailer**: copy the `Co-Authored-By` line from the session's instructions, so it names the current model. If there is none, leave it out.

6. If a hook blocks the commit, fix the cause and commit again. Never use `--no-verify`.

7. When all commits are made, confirm the result, then report the commits and anything left uncommitted.

```bash
git log --oneline origin/develop..HEAD
git status --short
```
