## Workflow

1. Target the current repository unless another is explicitly requested. Inspect the branch, remotes, and conventions to establish head and base (respecting any user-specified base).
2. Read the full branch diff and commit messages (including bodies) relative to base. Inspect the working tree, but do not describe uncommitted work unless it is committed into the head branch before publication.
3. Extract issue references from commit messages (`#123`, `fixes`/`closes`, case variants, and `owner/repo#123`), deduplicate them, and verify they refer to relevant issues rather than unrelated PRs. If none apply, state `None found in branch commit messages`; never invent an issue number.
4. Use the repository's PR template if one exists (preserving required fields without duplicating sections); otherwise use the fallback body below.
5. Write `.tmp/pr.md` at the repository root: title on line 1, blank line 2, then body. Keep drafts and supporting files in `.tmp/`.
6. Run required local checks (tests, lint, typecheck, build, project validation), record exact commands and outcomes, and apply the due-diligence repair policy to failures (including unrelated ones). Never claim unverified passes or publish while required checks fail.
7. Existing authorization to create or update the PR authorizes publication with verified title and body without separate text approval. Honor explicit pre-publish review limits; for draft-only requests, present the title and body and stop; if publication is unauthorized, prepare the draft and ask. Create/update authorization does not authorize merging, releasing, or deploying.
8. When publishing, run `gh pr create` / `gh pr edit` (check `gh pr <cmd> --help` for flags), specifying repo, base, and head explicitly on creation. Write the body alone (without the title line) to `.tmp/pr-body.md` and pass `--body-file`; never use commit autofill in place of the prepared text. Report the PR number, title, and direct GitHub URL.

## Description Rules

- Keep titles as concise change summaries.
- In the fallback body: 1–3 sentences for Description, 1 line for Type of Change, and 2 compact bullets for Test Procedure (checks and risks). List issue references without retelling them.
- Explain the problem solved, why, and resulting behavior; do not narrate the coding process, repeat the title, paste a commit log, or give a file-by-file inventory.
- Choose `Type of Change` from: `Bug fix`, `New feature`, `Breaking change`, `Refactor`, `Cosmetic`, `Documentation`, or `Workflow` (multiple only when each covers a substantive part of the diff).
- State verified test commands/results and diff-supported behavior or compatibility risks. Write `Not run` with the reason for unrun checks; never fabricate results or claim `No risk` without evidence.
- Treat commit issue refs as evidence to verify: use bare `#123` for related work and `Fixes #123` / `Closes #123` only when the diff resolves the verified issue (never infer closing intent from a bare reference).

## Fallback PR Body

Replace every placeholder with verified facts before presenting or publishing:

```markdown
## Related Issue Number

<Verified issue references, or None found in branch commit messages>

## Description

<Explain in first person what problem I addressed, why, and what behavior changed>

## Type of Change

<Applicable change type>

## Test Procedure

- Checks: <Commands or manual steps I ran and observed results; Not run with reason where applicable>
- Risks: <Affected behavior or compatibility that could break>
```
