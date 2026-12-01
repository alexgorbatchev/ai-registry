---
name: docs-writer
description: Use when reading, writing, reviewing, reorganizing, or archiving project documentation, including README.md files, root or nested AGENTS.md instructions, internal references, runbooks, engineering designs, and tickets.
author: alexgorbatchev
metadata:
  created_on: 2026-06-04 11:44
  last_modified: 2026-12-01 10:58
  status: current
---

## Execute the task

1. Establish the artifact, audience, requested change, and existing documentation conventions; inspect source evidence for affected claims.
2. Load the matching reference under **Artifact routing** before drafting. For agent instructions, load `prompt-writer` first; if unavailable, locate it via the catalog or repository sources, suspend dependent writing if still unavailable, and continue independent evidence gathering.
3. Apply **Internal documents** rules to internal procedures, runbooks, references, and designs. Keep native artifact formats for `README.md`, `AGENTS.md`, and tracker ticket bodies; do not add internal-document frontmatter to them.
4. Write maintained documentation in present tense; remove stale transitional or changelog narration. Verify affected claims, commands, and links against source evidence, and report unresolved claims rather than presenting them as verified.

## Internal documents

Start every internal documentation file with this YAML frontmatter:

```yaml
---
created_on: YYYY-MM-DD HH:MM
last_modified: YYYY-MM-DD HH:MM
status: current
---
```

- **Timestamps**: Strict `YYYY-MM-DD HH:MM` in the user's local timezone. Verify current time and timezone via a clock tool or system command before writing; use the user's stated timezone when supplied, otherwise the machine's local timezone. Never silently use UTC or copy a UTC result into these fields; ask if local timezone cannot be established. Set both on creation; update only `last_modified` on edits, preserving `created_on` and never converting historical timestamps with unknown timezone.
- **Status**: Only `current` (active) or `archived` (superseded), unless explicitly requested otherwise.
- **Sensitive data**: Never write secrets, raw tokens, credentials, or private internal hostnames into public-repository documents. Private repositories have no such restriction.
- **Audience**: Human-facing documents put purpose and target audience near the top with ordered, copy-pasteable procedures. Agent instructions follow `prompt-writer`.
- **Layout and lifecycle**:
  - General internal docs & references: `<%- env("DOCS_INTERNAL_DIR", "docs/internal") %>/`.
  - Engineering designs: `<%- env("DOCS_INTERNAL_DIR", "docs/internal") %>/eng-designs/`.
  - Archived general docs: move to the nearest `archived/` subdirectory (e.g., `<%- env("DOCS_INTERNAL_DIR", "docs/internal") %>/archived/` or `<%- env("DOCS_INTERNAL_DIR", "docs/internal") %>/auth/archived/`).
  - Completed engineering designs: promote/move to `<%- env("DOCS_INTERNAL_DIR", "docs/internal") %>/references/` as long-term reference documentation.

## Artifact routing

### Engineering design documents

Read [engineering design rules](references/eng-designs.md) before drafting or hardening technical specs, API/TypeScript contracts, and ambiguity sweeps; use [the engineering design template](assets/eng-designs-template.md) for section and contract structure.

### Project and issue tickets

Load `issue-tracker` before selecting, creating, or updating tickets; it owns storage, dependencies, task state, claims, completion, and handoffs. If unavailable, consult its CLI help and suspend only operations whose contract remains unavailable. This skill owns ticket content, not a parallel Markdown task system or duplicated state in frontmatter. Preserve repository-specific content requirements, including request attribution when required.

- State the current problem, realistic trigger and consequence (do not inflate urgency), and requested outcome.
- Include standalone observed context so work can proceed without the conversation: source paths, reproduction steps or errors, decisions, scope, and exclusions; expand conversational IDs and distinguish verified evidence from assumptions.
- Record prerequisites and affected work via the tracker's dependency mechanism (not a second Markdown dependency graph); link supporting designs where useful.
- Define observable acceptance criteria covering resulting behavior, preserved contracts, applicable validation, required platform/UI evidence, and existing review gates; do not invent an independent-review requirement for every ticket.
- Use [the ticket content template](assets/tickets-template.md) only for sections the ticket needs; native tracker fields own title, status, and lifecycle.

### Repository agent instructions (`AGENTS.md`)

Read [AGENTS.md authoring](references/agents.md) for evidence gathering, root/nested placement, standing-rule persistence, and preservation during rewrites. Use [structure options](assets/agents-templates.md) only when helpful. Require `prompt-writer` for composition; load `skill-writer` only when also editing a skill bundle.

### Repository READMEs (`README.md`)

This skill owns README structure, tone, and content for every project. Read the shared contract first, then exactly one variant:

- **Shared contract (always)**: [README contract](references/readme.md). Never copy shared rules into a variant file, another skill, or a project.
- **CLI tools and terminal programs**: [CLI README variant](references/readme-cli.md) and [CLI README template](assets/readme-cli-template.md).
- **Libraries, packages, services, applications**: [Library README variant](references/readme-library.md) and [Library README template](assets/readme-library-template.md).
