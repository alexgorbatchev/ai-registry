# Engineering Design Docs

Produce docs another engineer can implement without design interpretation. Prefer exact contracts over recommendations.

## Path and lifecycle

- Write new designs to `<%- env("DOCS_INTERNAL_DIR", "docs/internal") %>/eng-designs/<topic>.md` (`kebab-case`) with the internal-document YAML frontmatter from [SKILL.md](../SKILL.md). Keep an existing design's canonical path when hardening it unless explicitly asked to move it.
- **Implemented**: Promote/move to `<%- env("DOCS_INTERNAL_DIR", "docs/internal") %>/references/` as maintained reference documentation.
- **Superseded**: Move to `<%- env("DOCS_INTERNAL_DIR", "docs/internal") %>/eng-designs/archived/<topic>.md`, preserve `created_on`, update `last_modified`, set `status: archived`, mark the archived state prominently, and link the replacement doc if one exists.

## Workflow

- **Drafting new**: Read [the engineering design template](../assets/eng-designs-template.md), capture the verified current-system baseline before describing target state, and fill every required section with chosen implementation details.
- **Hardening existing**: Audit for ambiguity first; replace soft language, unresolved choices, wildcards, and prose-only contracts while preserving product decisions.

Execution order:

1. Lock objective, scope, and explicit non-goals.
2. Inspect current code and record the verified baseline separately from target-state requirements.
3. Convert product decisions into chosen engineering decisions (rejecting the main wrong alternatives).
4. Specify exact files/modules (no wildcards when knowable), DB schema/migrations, TypeScript request/response/event/persisted types (not prose), runtime state transitions, validation/repair behavior, and UI interaction rules.
5. Define risk-minimizing implementation order, test coverage, out-of-scope rejection list, and an objectively verifiable definition of done.
6. Run the **Ambiguity sweep**, then run a mandatory review pass using an independent review workflow or review subagent, resolving every identified issue until a completely clean review is returned.

## Exactness and decision rules

- Never write a recommendation memo or architectural choice menu when asked for an engineering design.
- Replace soft verbs (`should`, `may`, `recommended`, `suggested`, `ideally`) with hard requirements (`must`, `must not`) for in-scope behavior; use future phrasing only for explicit out-of-scope items.
- Do not use placeholder phrases (`if needed`, `for example`, `etc.`, `and more`) or vague verbs (`support X` without exact request, response, and state semantics) in core implementation sections.
- Do not use wildcard paths (`foo/*`) when exact files are knowable, do not describe new endpoints in prose alone, do not mix baseline facts with target requirements, and do not preserve earlier ambiguity or stale codebase assumptions.
- Make routine implementation choices within authorized requirements and established architecture. When a material product or architecture decision remains unresolved, record the exact question, suspend only the dependent sections and work, and continue independent authorized work without inventing requirements.

## Ambiguity sweep

Before submitting for review, verify none of these remain:

- Soft verbs, placeholder phrases, wildcard file plans, or prose-only API contracts.
- Duplicated or conflicting contracts across sections.
- Undefined ownership for data updates, persistence, or validation.
- Naming mismatches across frontend, backend, and schema sections.
- Outdated baseline claims that no longer match the repository.
