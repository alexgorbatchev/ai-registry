---
name: opencode-conversation-analysis
description: Use when analyzing OpenCode conversation history to identify recurring themes, communication patterns, or how a user steers coding agents across sessions.
author: alexgorbatchev
metadata:
  created_on: 2026-10-14 19:41
  last_modified: 2026-12-01 11:00
  status: current
---

Requires Bun. Never read `chunk_*.jsonl` or `all_messages.jsonl` directly in the main context (~320k chars / ~80k tokens per chunk); pass chunk paths to parallel `general` subagents and synthesize their structured JSON results.

## Workflow

1. **Extract chunks:**
   ```bash
   bun "<%- file_dir %>/scripts/extract.ts" --output-dir "<%- repo_root %>/.tmp/opencode-analysis"
   ```
   Pass `--output-dir` explicitly: the script's built-in default is `.opencode-analysis`, whereas this workflow writes to `<%- repo_root %>/.tmp/opencode-analysis`. The extractor replaces only its own prior `chunk_*.jsonl` files there; preserve unrelated files and leave artifacts in older output locations in place unless ownership and retention rules permit cleanup. Run `--help` for `--db` and `--storage-dir` overrides. By default it extracts main-session user messages (`>= 10` chars, ~320k-char chunks) from SQLite with legacy JSON fallback. Review the printed chunk summary.

2. **Analyze all chunks in parallel:** In a single turn, spawn one `general` subagent per `chunk_N.jsonl` with this prompt:
   ```text
   Read `<%- repo_root %>/.tmp/opencode-analysis/chunk_N.jsonl` (JSONL fields: session_id, session_title, timestamp, text).

   Identify recurring themes in how the user steers AI coding assistants:
   - How they give feedback and correct mistakes
   - How they scope or refine requests
   - Communication style preferences
   - Technical approaches they emphasize

   Return ONLY valid JSON:
   {
     "themes": [
       {
         "name": "Short Descriptive Name",
         "description": "1-2 sentences describing the pattern",
         "examples": ["direct quote 1", "direct quote 2", "direct quote 3"]
       }
     ]
   }
   ```

3. **Synthesize and present:** Collect all returned theme objects, merge overlapping themes and their quotes, rank by number of chunks each theme appeared in, and select the 2-3 strongest quotes per theme. Output directly to the user (do not write a file unless asked) as markdown:
   - Heading: `# Themes in How You Steer AI Coding Assistants`
   - Summary line: `Analysis of N messages across M sessions (date range)`
   - Horizontal rules separating numbered `## 1. Theme Name` sections, each with a concise description and `**Examples:**` bullet list of direct quotes.

## Customisation and storage schema

`CHUNK_SIZE` (320000), `MIN_TEXT_LEN` (10), subagent filtering (`parent_id IS NULL` / `parentID`), and timestamp filtering are hardcoded in `scripts/extract.ts` rather than CLI flags; adjust them there when custom extraction is requested.

Load [references/storage-format.md](references/storage-format.md) only when writing custom queries against OpenCode storage or modifying `scripts/extract.ts` filters.
