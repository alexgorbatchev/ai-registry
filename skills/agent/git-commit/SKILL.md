---
name: git-commit
description: Use when asked to commit changes or when committing task-owned changes to finish authorized work in a Git repository.
author: alexgorbatchev
metadata:
  created_on: 2026-06-10 06:25
  last_modified: 2026-12-01 10:58
  status: current
---

## Scope Selection

- **Default (changed files only):** Commit only the files you modified, leaving other agents' and collaborators' working-tree edits and staged index entries untouched.
- **Explicit override (all files):** Only commit accumulated unrelated changes when the user explicitly asks to commit all/everything (e.g., "commit all", "commit everything").

## Staging and Index Safety

- Name your paths on every commit: run `git add -- <paths>` for untracked files, then `git commit -- <paths>` (listing both paths of a rename). Git records those paths from the working tree without disturbing the shared index. Never commit without paths, and never use `git commit -a`, `git add -A`, or `git add .` — other sessions' staged changes would land in your commit.
- When one file contains hunks for separate commits, commit each hunk set through a private index so the shared index stays untouched, then refresh that file in the shared index:
  ```sh
  tmp=$(mktemp) && GIT_INDEX_FILE="$tmp" git read-tree HEAD
  GIT_INDEX_FILE="$tmp" git apply --cached <patch-holding-only-this-commits-hunks>
  GIT_INDEX_FILE="$tmp" git commit -m "<message>" && rm "$tmp"
  git reset -q -- <file>
  ```
- Do not modify files merely to accommodate commits.

## Commit Structure and Hygiene

- Group changes by intent (feature, fix, refactor, docs, tests) into one commit per cohesive change set; never combine unrelated changes.
- Omit local development-environment specifics such as absolute machine paths.
- Attribute a commit to an associated ticket only when repository publication policy permits it. Keep private tracker numbers and content out of public commit messages (record the commit in the private ticket instead). Follow repository conventions, omit attribution when no ticket applies, and never fabricate one.
- Follow repository commit conventions, defaulting to Conventional Commits (`<type>[optional scope]: <description>`, with optional body and footers).
