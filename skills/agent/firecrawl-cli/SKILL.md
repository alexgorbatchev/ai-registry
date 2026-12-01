---
name: firecrawl-cli
description: Use to scrape or crawl websites, map URLs, search the web, extract structured data from web pages, or run AI web agents.
author: alexgorbatchev
metadata:
  created_on: 2026-06-24 17:03
  last_modified: 2026-12-01 10:58
  status: current
---

**Never** set or override `FIRECRAWL_API_URL` or pass `--api-url` to point at `https://api.firecrawl.dev` — this environment is configured for a local private Firecrawl server. Rely on the default environment.

Run `firecrawl --help` and `firecrawl <command> --help` for full flags and schemas. Main subcommands:

- `firecrawl scrape <url>` — scrape a single page to markdown, HTML, screenshots, or schema-constrained JSON (`--format`, `--schema` / `--schema-file`, `--output`, `--json`).
- `firecrawl map <url>` — discover URLs on a site (`--limit`, `--search`, `--output`, `--json`).
- `firecrawl search <query>` — search the web and optionally scrape results (`--scrape`, `--limit`, `--json`).
- `firecrawl agent <prompt-or-job-id>` — run an AI web extraction agent (`--wait`, `--schema` / `--schema-file`, `--status`, `--cancel`, `--json`).
