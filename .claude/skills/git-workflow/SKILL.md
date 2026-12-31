---
name: git-workflow
description: WellTrack's branch, commit and pull request workflow. Use before starting any task or code change (to create the branch), and when finishing one, ticking it off in documents/Tasks.md, pushing, or opening a pull request.
---

# Git Workflow

`develop` is the integration branch: branch from it and target pull requests at it. Never commit directly to `develop` or `main`.

## 1. Start: create a branch

Before changing files, check `git status` and the current branch. If already on a branch for this work, stay on it. Otherwise branch from an up-to-date `develop`:

```bash
git fetch origin
git switch -c feature/<task-number>-<brief-description> --no-track origin/develop
```

- The task number is the section number in `documents/Tasks.md`, e.g. `feature/1.6-symptom-log-endpoints`.
- Without a matching task, leave the number out: `feature/mcp-example-config`. Use `docs/<brief-description>` for documentation-only work.
- If there are uncommitted changes that don't belong to this work, ask the user what to do with them. Don't stash or discard them.

## 2. Work: make atomic commits

Commit with the `commit-changes` skill, which holds the message format. Each commit is one logical change; a task usually ends up as `feat:`, then `test:`, then `docs:`.

## 3. Finish: verify and tick the task

1. Meet the testing and documentation requirements in `CLAUDE.md`. In each package you changed (`backend/`, `frontend/`), run `npm test`, `npm run typecheck`, `npm run lint` and `npm run format:check`. Backend tests need PostgreSQL running.
2. Tick the completed items in `documents/Tasks.md` and commit that with the docs, so it is part of the pull request. Tick only what is done and passing.

## 4. Open a pull request

Finishing a task includes opening its pull request. For other work, push and open one only when the user asks.

```bash
git push -u origin HEAD
gh pr create --base develop --title "<title>" --body-file - <<'BODY'
## Summary
What changed and why.

## Decisions
Choices a reviewer should know about. Leave this section out if there are none.

## Testing
What was run and the result, what wasn't run, and any migration or setup step.
BODY
```

- Title: commit-style and matching the task, e.g. `feat: symptom log endpoints (task 1.6)`.
- End the body with the Claude Code attribution line if the session's instructions give one.
- If the branch already has an open pull request, push to it and update its description instead of opening another.
- Give the user the link. Leave merging to them.
