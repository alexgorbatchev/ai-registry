---
name: github-pr
description: >-
  Use when preparing, writing, creating, or updating GitHub pull requests with
  the gh CLI, including PR titles and descriptions, attaching screenshots or
  videos to PR descriptions and comments, when reviewing and responding to
  review comments on a GitHub pull request, requesting re-review, or merging, closing, or
  superseding a GitHub pull request.
author: alexgorbatchev
metadata:
  created_on: 2026-10-01 21:08
  last_modified: 2026-12-01 11:01
  status: current
---

Choose the mode from the request and follow its reference:

| Request | Read and follow |
| --- | --- |
| Draft, create, or update a PR title or description | [Creating](references/creating.md) |
| Review or respond to PR feedback, or request re-review after addressing it | [Reviewing](references/reviewing.md) |

Every mode also applies [External Contributors](#external-contributors) whenever a PR is merged, closed, or replaced by another PR.

## Required Review

If you own delivery of a PR and the repository requires independent review, initiate it yourself via the repository's designated review workflow as soon as its prerequisites pass, using the current head and check results. A PR watch only reports changes (it does not launch the reviewer), and an empty hosted checks list does not delay review when the repository accepts a passing local check record. Re-initiate required re-review when the head changes and its prerequisites pass; if you cannot start the reviewer, record the specific blocker and keep the review gate open.

When the repository assigns you responsibility for posting the independent verdict, submit it for the reviewed commit using the designated GitHub identity. If the available tool cannot submit as that identity, report the submission blocker. A configured reviewer account alone does not establish that a review is underway.

## Attachments

- Attach images and videos exclusively via `gh`'s `--attach` flag on `gh pr create`, `gh pr edit`, and `gh pr comment` (consult `gh pr <cmd> --help` for syntax and limits). Never upload through a browser, paste local paths, or hand-write asset URLs; if `--help` lacks `--attach`, report that the installed `gh` lacks attachment support instead of using another upload route.
- To place media inline inside an existing body, save the body with `gh pr view <number> --json body --jq .body`, insert references matching the exact paths passed to `--attach`, and submit with `--body-file` plus the matching `--attach` flags.
- Place each video reference alone in its own paragraph so it renders as a player instead of a link (no alt text).
- `--attach` accepts image/media files (PNG, GIF, JPEG, SVG, MP4, MOV, WebM) and requires push access. Public-repo uploads are readable without authentication — verify screenshots contain no secrets, tokens, or private data before attaching.
- On partial failure, `gh` posts the succeeded uploads and exits non-zero; read the posted body before retrying so retries do not duplicate attachments.

## Commits

Determine the target repository's commit message convention before the first commit (including commits addressing review feedback):

- Inspect `CONTRIBUTING.md`, `AGENTS.md`, commitlint/commitizen config, and `commit-msg` hooks first, then `git log --format=%s -20 <base>` (explicit docs and tooling outrank history).
- Match the convention's format, type/scope vocabulary, casing, tense, length limit, body, and required trailers or issue refs. Default to Conventional Commits (`<type>(<scope>): <summary>`) when none exists and state that choice in the report.
- Describe the behavior each commit changes, never the review process (never title a commit `address review comments` or similar). When a `commit-msg` hook rejects a message, rewrite it; never bypass with `--no-verify`.

## External Contributors

Thank the author of an external PR on that PR once its outcome is final:

1. Check `gh api repos/<owner>/<repo>/pulls/<number> --jq '.user.login, .user.type, .author_association'`. The author is external when `.user.type` is not `Bot` and `.author_association` is not `OWNER`, `MEMBER`, or `COLLABORATOR` (`CONTRIBUTOR` still counts as external).
2. Post only when the outcome is final: right after merge; after the superseding PR merges (if it closes unmerged, the external PR is not superseded — report that instead of thanking); or when closing without landing.
3. Read the PR conversation first and skip posting if the account owner already thanked the author for this outcome.
4. In two or three sentences following [Writing Rules](#writing-rules), thank the author and state where the work landed (the merge itself, or the superseding PR, landed commit SHAs, and whether original authorship was preserved) or the concrete closure reason.
5. Post with `gh pr comment <number> --body-file <file>`. Merge, close, or supersede authorization covers this comment; if posting fails, report the error and the drafted text.

## Writing Rules

- Write PR descriptions, comments, and replies posted from the user's account in first person as the account owner (`I`, `me`, `my`), including updates, review replies, approval statements (`I approved landing this change`), and landing notices. Never refer to the account owner as `the user`, `the requester`, or `the human`, or narrate an assistant intermediary. Separate bot reviews speak only for that bot's identity.
- Ground every first-person statement in actual work, check results, and authorization; voice does not grant approval or justify inventing actions or decisions.
- Keep posted text concise and free of emojis, AI signatures, assistant attribution, or conversational filler (reactions placed through the reactions API are not posted text).
- In GitHub text, use autolinked refs (`#123`, `owner/repo#123`, commit SHAs) instead of pasting URLs. In reports to the user, include direct GitHub URLs because terminal/chat does not autolink `#123`.
