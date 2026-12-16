---
name: rapid-demo
description: Use when building rapid working local demos, full-stack prototypes, or practice problem APIs, including quick demos or prototypes with parallel subagent review.
author: alexgorbatchev
metadata:
  created_on: 2026-08-20 14:15
  last_modified: 2026-12-16 04:32
  status: current
---

## Execution and subagent strategy

1. **Single-editor rule:** The parent orchestrator is the lead and only file editor; do not let subagents modify files directly.
2. **Parallel review wave:**
   - **Cases agent:** At start, spawn a read-only `reviewer` subagent in parallel to analyze requirements and output at most 6 critical acceptance and edge cases.
   - **Test and black-box checker:** Once runnable, spawn a second read-only `reviewer` subagent to run `bun test` and black-box HTTP checks, reporting only blocking failures.
3. **Acceptance checks and optional timebox:**
   - Define scope and concrete acceptance checks before implementation; complete tests and end-to-end verification before reporting completion.
   - Apply a timebox only when explicitly requested (asking for a quick demo alone sets no deadline). When timeboxed, reserve verification time inside the budget without weakening correctness, checks, or scope.
   - On timebox expiry, stop new implementation, preserve source changes, runtime data, and verification state, and report completed checks, unfinished work, failed or unrun checks, and the next action to resume. Never claim incomplete or unverified work is complete or production-ready.
   - On blockers, record the blocker, attempted recovery, affected work, and exact input or external change needed; suspend only dependent work and continue independent work within existing authorization and any remaining timebox.

## Technical stack and architecture

- **Runtime and database:** Bun + TypeScript + `bun:sqlite` with native `Bun.serve()`.
- **Dual surface:** Expose both a JSON REST API (`/api/...`) and a server-rendered Web UI (`/` and `/ui/...`).
- **Zero client-side JavaScript:** Emit zero `<script>` tags and no client JS. Drive searches with `<form method="GET">` and mutations with `<form method="POST">` (`application/x-www-form-urlencoded`) returning `302 Found` redirects to `/` with `?message=...` or `?error=...` flash query parameters.
- **UI design tokens and layout:** Use the light slate/blue palette (`--bg: #f8fafc`, `--card-bg: #ffffff`, `--text: #0f172a`, `--text-muted: #64748b`, `--primary: #2563eb`, `--primary-hover: #1d4ed8`, `--success: #16a34a`, `--success-bg: #f0fdf4`, `--danger: #dc2626`, `--danger-bg: #fef2f2`, `--border: #e2e8f0`, `--radius: 8px`), wide container (`width: 90%; max-width: 1800px; margin: 0 auto;`), responsive auto-fit card grid (`repeat(auto-fit, minmax(320px, 1fr))`), top success/error flash banners, bordered data tables, uppercase status badges, and compact danger action buttons.
- **`datetime-local` normalization:** HTML `datetime-local` submits `YYYY-MM-DDTHH:mm` without a timezone; always append `:00.000Z` before `new Date()` so parsing stays UTC across browser timezones.
- **Immediate default render:** Auto-run default search queries on initial `GET /` so the page renders populated data immediately.

## Verification and delivery

- **`justfile` recipes:** Include `dev` (`bun --watch src/index.ts`), `run` (`bun src/index.ts`), and `test` (`bun test`); keep `package.json` to metadata and dependencies.
- **End-to-end verification (`verify.ts`):** Boot the server on port `0`, execute `fetch()` calls against Web UI forms and REST endpoints, and assert `0` `<script>` tags in returned HTML.
- **Final delivery:** Provide start and test commands, summarize verified acceptance-check results, and state known gaps, unfinished work, blockers, failed or unrun checks, and the next action to resume. Do not assign a completion score.
