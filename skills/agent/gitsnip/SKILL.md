---
name: gitsnip
description: >-
  Use gitsnip to explore remote Git repositories or fetch selected directories,
  files, and globs for source inspection.
author: alexgorbatchev
metadata:
  created_on: 2026-04-15 21:48
  last_modified: 2026-12-16 04:32
  status: current
---

Use `gitsnip` to inspect remote GitHub repositories or fetch selected paths from them without a full clone. Run `gitsnip --version` and `gitsnip --help` for full syntax and flags (note: the CLI uses `--version`, with no provider flag or `version`/`completion` subcommands).

## Rules

- Always pass `-o <output_dir>` for agent work (prefer `.tmp/gitsnip/<name>`). Extra positional arguments are parsed as source paths, not the destination — a destination reported as a missing source path means `-o` was omitted. Use `.` as the path to fetch the full repository.
- Use repository-relative paths and quote globs so the local shell does not expand them.
- Existing files are protected by default. Resolve collisions with a fresh destination; pass `--force` only when overwriting those specific files is authorized.
- Authenticate to private repositories via existing SSH auth, Git credential helpers, or `GH_TOKEN`/`GITHUB_TOKEN`. Keep credentials out of source URLs and logged commands.
- Leave `--method` at `auto` unless a transport is required (`auto` uses sparse Git when Git is available, else the GitHub API; `api` supports `github.com` only). If a GitHub API rate-limit failure occurs, retry with `-m sparse` when Git is available.

## Workflow

1. Identify the source, revision (`-b <ref>`, or omit for the default branch), and scope; ask for a missing repository when the task does not establish it.
2. Download into a task-owned directory under `.tmp/gitsnip/` with `-o`. Pass `--json` when the resolved commit/ref matters (JSON goes to stdout; normal progress goes to stderr).
3. Verify the exit code (`0` success, `1` download failure, `2` invalid arguments, `130` interrupted) and downloaded paths before reading them. Report an unavailable revision, missing path, or access failure instead of silently substituting another source or branch.
4. Remove task-owned temporary downloads after their last consumer unless needed for follow-up work.
