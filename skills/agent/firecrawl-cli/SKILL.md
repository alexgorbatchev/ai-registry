---
name: firecrawl-cli
description: Use when reading a public web page, such as documentation, an article or a changelog, including JavaScript-rendered pages, or when searching the web, listing a site's URLs or extracting structured data from a page. Use instead of curl for web pages; keep curl for APIs, raw files and downloads.
author: alexgorbatchev
metadata:
  created_on: 2026-06-24 17:03
  last_modified: 2026-12-29 08:45
  status: current
---

**Never** set or override `FIRECRAWL_API_URL` or pass `--api-url` to point at `https://api.firecrawl.dev` — this environment is configured for a local private Firecrawl server. Rely on the default environment.

Run `firecrawl --help` and `firecrawl <command> --help` for full flags and schemas. Main subcommands:

- `firecrawl scrape <url>` — scrape a single page to markdown, HTML, screenshots, or schema-constrained JSON (`--format`, `--schema` / `--schema-file`, `--output`, `--json`). If the result is only a loading placeholder, retry with `--wait-for 5000` (milliseconds).
- `firecrawl map <url>` — discover URLs on a site (`--limit`, `--search`, `--output`, `--json`).
- `firecrawl search <query>` — search the web and optionally scrape results (`--scrape`, `--limit`, `--json`).
- Do not use `firecrawl agent`: it needs Firecrawl Cloud, and the local server rejects it. Combine `search`, `map` and `scrape` instead.
