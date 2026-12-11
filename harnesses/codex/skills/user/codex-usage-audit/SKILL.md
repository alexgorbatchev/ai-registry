---
name: codex-usage-audit
description: Use when explicitly invoked to audit Codex token usage across environments, break down usage by project and work unit, or assess what the work delivered.
author: alexgorbatchev
metadata:
  created_on: 2026-12-10 21:48
  last_modified: 2026-12-10 21:48
  status: current
---

1. Resolve the time window and environment list from the request. For named workers, use the workers skill to resolve SSH aliases. Run the [collector](scripts/report.ts) with Bun and consult its `--help` for inputs. Include the current host when requested. A failed host returns a nonzero status and leaves available results in the report directory. Report the missing coverage and retry recoverable failures.
2. Show the project and work-family breakdown from the generated HTML. Use the project totals for reconciliation and the work-unit CSV for turn-level drill-down. Keep every work family visible, including those with missing objectives. Call out sessions that worked on another project and retain the logged project in the exports.
3. For questions about value delivered, inspect the largest and most relevant work families. Treat objectives and reported completions as transcript evidence, then check Git ancestry, release tags, or deployment receipts before claiming that work landed or shipped. Name concrete outcomes, tests, and blockers. A family can span several tasks, so assign tokens to the logged family or turn unless finer attribution is independently established.

Distinguish cached input, uncached input, reasoning output, and other output. Treat counts as token volume and use uncached input plus output when comparing where work went. Keep transcript excerpts and exports local unless the user authorizes publication.
