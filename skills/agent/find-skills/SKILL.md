---
name: find-skills
description: Use when discovering or installing agent skills, including when the user asks "how do I do X", "find a skill for X", "is there a skill that can...", or wants to extend agent capabilities with an installable skill.
author: alexgorbatchev
metadata:
  created_on: 2026-04-15 21:48
  last_modified: 2026-12-01 10:58
  status: current
---

Search the open agent skills catalog (`https://skills.sh/`) with the Skills CLI (`npx skills`; run `npx skills --help` for full options):

- `npx skills find <query>` — search by keyword (try specific terms and synonyms if the first query misses)
- `npx skills add <owner/repo@skill>` — install a skill
- `npx skills check` / `npx skills update` — check for or apply updates

## Workflow

1. Run `npx skills find <query>` with targeted keywords for the user's domain and task.
2. For each relevant result, report the skill name and purpose, its install command (`npx skills add <owner/repo@skill>`), and its `https://skills.sh/...` link.
3. Install only when the user asks to proceed: `npx skills add <owner/repo@skill> -g -y` (`-g` installs globally at user level; `-y` skips prompts). When working inside a repository that defines its own skill-vendoring wrapper, follow that repository's workflow instead.
4. If no matching skill exists, say so, offer to handle the task directly, and mention `npx skills init` for scaffolding a custom skill.
