---
name: gitea
description: Create and manage Gitea repositories and inspect Gitea Actions using Tea CLI and direct Gitea credential or API workflows. Use when asked to create a repo, make a "tea repo", inspect Tea logins, check whether a repo exists, configure or update a Git remote, push local branches, verify remote repository state, or diagnose CI or workflow failures on a Gitea host.
author: alexgorbatchev
metadata:
  created_on: 2026-05-06 11:40
  last_modified: 2026-12-16 04:32
  status: current
---

## Visibility and API rules

- Always create repositories as **private**; never create or suggest public repositories on self-hosted Gitea hosts.
- Before any direct API call, inspect the instance's `/swagger.v1.json`. Self-hosted instances may run Forgejo, whose API differs and overrides Gitea documentation.

## Tea CLI and authentication

Prefer the `tea` CLI first when the user asks for a "tea repo" or references Tea (consult `tea <cmd> --help` for flags), using the configured user login for the target host unless another login is named. Fall back to the Git credential-store / API workflow when Tea has no usable login.

- **Quirk:** For user-owned repos under the logged-in user, omit `--owner` on `tea repos create --login <login> --name <repo> --private` — Tea may treat `--owner <user>` as an org lookup and fail with `GetOrgByName`. Pass `--owner <org>` only for org-owned repos.
- Capture Git credential-helper output strictly inside the same shell invocation that uses it; never print helper output, passwords, or tokens into tool results, logs, or reports:
  ```bash
  while IFS='=' read -r k v; do
    case "$k" in username) user=$v ;; password) pass=$v ;; esac
  done < <(printf 'protocol=https\nhost=%s\n\n' "$host" | git credential fill)
  ```
- If authentication is missing or invalid, record the named requirement, suspend only remote-dependent actions, and continue authorized local work. Request access through the approved configuration channel; never ask for secrets in chat or invent credentials.

## Gitea Actions CI inspection

Do not assume `gh run` works on non-GitHub remotes. `tea actions` is usable only with an existing login; if none exists, query the API with existing Git credentials instead of asking for a token first.

- Endpoints (authenticated with `$user:$pass`, using `-L` on logs):
  - Runs: `GET /api/v1/repos/<owner>/<repo>/actions/runs?limit=10&branch=<branch>`
  - Jobs: `GET /api/v1/repos/<owner>/<repo>/actions/runs/<run-id>/jobs`
  - Logs: `GET /api/v1/repos/<owner>/<repo>/actions/jobs/<job-id>/logs`
- Keep identifying data out of reports and skill updates: omit actor emails, personal names, avatars, tokens, and credential output, and redact internal runner or container names unless needed to explain the failure. Report only the durable failure signature: workflow name, run ID, job/step name, failing command, commit SHA, and minimal sanitized error text.
- **Known Bun + Gitea pattern:** During `bun install --frozen-lockfile`, a 404 shaped like `/api/v1/repos/<external-owner>/<external-repo>/tarball/<sha>` means Bun tried resolving an external Git dependency through the Gitea API host, not that the external SHA is missing. Fix the dependency specifier or CI environment for direct external resolution; never add a compatibility shim.

## Create repository and configure remote

1. Determine `<owner>` (explicit if given) and `<repo>` (prefer current directory name or `package.json` name when obvious).
2. Check existence (`tea repos --login <login> --output json <owner>/<repo>` or `GET /api/v1/repos/<owner>/<repo>`). If missing, create with `private: true` and `auto_init: false` (via `tea repos create ... --private` or `POST /api/v1/user/repos`, checking `/swagger.v1.json` for org creation).
3. Configure `origin` as `https://<gitea-host>/<owner>/<repo>.git`: add if absent, keep if already matching. If `origin` points elsewhere, inspect current remote, ownership, and destination: honor an explicit instruction or standing grant to replace that specified remote without re-asking while preserving unrelated remotes; otherwise preserve `origin`, record the conflict and required decision, and suspend only the remote mutation and dependent publication. Never infer replacement permission from a publish request alone.

## Pre-push safety, push, and verification

1. Before pushing, inspect repo object size (`git count-objects -vH`) and largest tracked paths/blobs. Do not blindly push generated outputs, secrets, browser profiles, huge media, or multi-GB git objects.
2. If publication risk exists, report the concrete finding without exposing secrets. Before destructive cleanup or history rewriting, verify exact paths/refs, ownership, and authorization: honor an existing explicit grant without re-asking; otherwise preserve the repository, prepare the reviewable repair, and suspend only the destructive action and dependent publication. Never delete session data or another owner's work, and never treat publication approval as permission to rewrite history.
3. Push only after the safety check passes or the user approves the trade-off. If `git push` prompts or hangs on auth reuse, retry with an explicit auth header derived from the credential store instead of changing the saved remote URL.
4. Verify `git remote -v`, `git branch -vv`, `git ls-remote --heads origin`, and that the remote repo exists at `https://<gitea-host>/<owner>/<repo>`.
5. Report back: repo URL, private visibility, whether `origin` was added or reused, push outcome, and any remaining blockers.
