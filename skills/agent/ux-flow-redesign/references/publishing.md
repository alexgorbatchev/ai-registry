# Publishing and verification

- [Where artifacts live](#where-artifacts-live)
- [The docs index](#the-docs-index)
- [Serving](#serving)
- [Docs-site tests](#docs-site-tests)
- [Diagram regeneration recipe](#diagram-regeneration-recipe)
- [Wireframe lint](#wireframe-lint)
- [Link crawl](#link-crawl)
- [Visual evidence](#visual-evidence)
- [Privacy](#privacy)
- [Reporting](#reporting)

Owns Phase 9 publishing and checks; [Phase 9](../SKILL.md#phase-9-publish-and-verify) owns the gate. Run commands from project root (`<origin>` = running server origin).

## Where artifacts live

- Move design artifacts from scratch into `<docs>/ux-flows/` immediately before linking them in tickets/reports (scratch dirs may auto-clean); delete scratch copies of private data once unneeded.
- `<state>/` and `<local>/` paths follow [SKILL.md](../SKILL.md#artifact-layout-and-naming); docs never link either, and `<docs>/ux-flows/*.delivery.json` stays untracked ([Running Archify](diagrams.md#running-archify)).
- Every Markdown doc starts with YAML front matter (`created_on`, `last_modified` in local `YYYY-MM-DD HH:MM`, `status: current`); update `last_modified` on every edit, including scripted ones.
- Never hand-edit or reformat generated diagram HTML (exclude it from formatters; edit spec and re-render). Format proposals, `patterns.md` and wireframes with the project formatter and run checks before committing. Use `git commit -F <file>` when project rules forbid heredocs.
- Commit/publish ownership follows `SKILL.md` "Scope boundaries"; a flow's publish includes docs-index rows and any regeneration-recipe update.

## The docs index

`scaffold-flow.ts --init --docs-index <docs>/index.md` appends [docs-index-section.md](../assets/templates/docs-index-section.md) once (rewriting `ux-flows/` links relative to the index):

- Fill remaining placeholders (`{{SCOPE_OF_THE_REVIEW}}`, `{{COMMIT_URL}}`, `{{FLOW_GROUP}}`, and replace `{{SHORT_REVISION}}` if diagrams trace another commit; use plain backticked short SHA if origin has no web commit view). Link `ux-flows/inventory.md` in place of `{{OPTIONAL_INVENTORY_LINK_OR_DELETE}}` or delete it.
- Keep `<!-- ux-flows rows: scaffold-flow.ts inserts new rows above this line -->` in the active group table; move rows to other `### <group>` tables (`Flow | Today | Proposed | Wireframe | Proposal | Redesign`) by hand.
- Replace any link to an ungenerated file in the index row, wireframe card and flow nav with `"not generated yet"` (crawl fails on broken links; restore when generated; nav lint catches missing links at Phase 6). Replace `"not filed yet"` per [Linking the ticket](proposals-and-tickets.md#linking-the-ticket).
- Link every other file under `<docs>` (research notes beside proposal links, later pages) directly from the index so docs-site link-set assertions pass.

## Serving

Use the first applicable option; whatever serves the site **must** send `.css` as `text/css` (else wireframes lose styles), and health-check it per [services](orchestration.md#services) before crawling/testing:

1. **Project dev runner static service** (e.g. devhost `serve`): use it instead of a custom server. If it renders Markdown client-side (returning raw Markdown source), view pages through the runner and run the template server on a spare loopback port for `crawl-site.ts` and docs-site tests, which require server-rendered HTML.
2. **Project's existing docs server:** verify server-rendered Markdown HTML, `text/css`, and loopback binding; fix gaps there instead of adding a second server.
3. **Template server** [serve-docs.ts](../assets/templates/serve-docs.ts): copy into the project (e.g. `scripts/serveDocs.ts`) when docs tooling is in scope, else run in place with `DOCS_DIR=<abs-docs> PORT=<port> [DOCS_TITLE=...] bun <skill>/assets/templates/serve-docs.ts`. Binds `127.0.0.1`, GET/HEAD only, allowlists `.html/.md/.css/.svg/.png` (extend `TYPES`/glob if needed), strips front matter on every request; requires `typeof Bun.markdown?.html === "function"`.

### Owner preview

Owners read pages from their own devices, so never hand them loopback or `.localhost` URLs as the primary preview. Set up before sending the first page:

1. Use the project's documented remote preview convention if any; otherwise use devhost's remote relay (read devhost's skill via `AGENT=1 devhost skill`, and read `[remote].domainSuffix` from devhost's machine `config.toml` on the serving host).
2. Create a devhost manifest outside `<docs>` with one service: `serve = "<abs-docs>"`, `host = "<name><public-suffix>"`, `primary = true`, `alwaysStart = true`; disable unneeded toolbar panels, at minimum `[devtools.chat]`. Start with `devhost start --remote --detach` (`devhost serve` alone does not register with the relay). If preview runs on another host, copy `<docs>` there on every owner-facing update and keep the copy command in `<state>/tools/`.
3. Request the hostname only **after** the stack reports started (a front CDN can cache relay 404s for static CSS for hours—if hit, move to a fresh hostname instead of waiting).
4. Verify through the relay's auth using project access tooling: index, one wireframe and one diagram return 200, and `wireframe.css` returns 200 `text/css` (repeat after every copy).
5. Record URL, manifest path, start command and copy command in `<state>/setup.md` (if private hostnames are permitted in repo) or in the task record.

If no relay or preview convention is configured, report the missing setup as a blocker with the exact fix (`[remote]` in devhost `config.toml` or project convention), serve locally, and continue.

## Docs-site tests

Add/extend these tests (and the regeneration recipe) whenever publishing docs in a project with a test runner unless project instructions forbid docs tooling; until then run the equivalent checks directly (`crawl-site.ts`, `lint-wireframes.ts`, and `wireframe.css` 200 `text/css`). Assert against the docs server (or an in-test template server if the primary server renders Markdown client-side):

- Index starts with H1; its local `.html` and `.md` link sets equal the files under `<docs>` (excluding the index itself, external links, and repo-host links outside `<docs>` such as `../references/*.md`).
- Every generated diagram (outside `ux-flows/wireframes/`) returns 200 and contains its SVG marker (Archify: `svg[aria-labelledby="archify-diagram-title archify-diagram-description"]`).
- Every wireframe returns 200 with a non-empty `h1` and `wireframe.css` link; `wireframe.css` returns 200 `text/css`.
- Every Markdown page returns 200 `text/html; charset=utf-8` starting with H1, non-empty `<title>`, and no `created_on:` in text.
- Encoded traversal paths (`..%2fpackage.json`, `ux-flows/..%2f..%2findex.md`) and missing pages return 404; malformed escapes (`%E0%A4%A`) return 400 or 404; against template server, HEAD returns 200 empty body and POST returns 405 `Allow: GET, HEAD`.

Re-run whenever adding a new page kind and confirm each new test fails without its fix.

## Diagram regeneration recipe

[Diagrams](diagrams.md#regeneration-recipe) owns the script. Add/extend it under the docs-tooling condition above when adding the first flow spec (POSIX `sh` uses `[ -e "$f" ] || continue` instead of `shopt -s nullglob`). Test with a stubbed diagram tool: empty spec folder passes without running, receipt files are skipped, a failing spec exits non-zero; confirm the empty-folder test fails without the guard.

## Wireframe lint

Run `bun <skill>/scripts/lint-wireframes.ts --site-root <docs> <docs>/ux-flows/wireframes` over the whole folder (`index.html` and `patterns.html` included), and re-run after any `wireframe.css` edit ([checking a page](design-language.md#checking-a-page)).

## Link crawl

```bash
bun --use-system-ca <skill>/scripts/crawl-site.ts <origin>/ --root-dir <docs>
```

Run before reporting on any run that wrote docs pages (review-only included; run with `--help` for flags). Non-obvious contracts:

- Pass `--root-dir <docs>` to detect unlinked `.html`/`.md` files. Pass repeatable `--ignore <regex>` (matched against resolved absolute URLs, e.g. `--ignore '/references/'`) only for repo-host links outside `<docs>`.
- Use `bun --use-system-ca` for locally trusted dev CAs (or `--insecure` fallback). Needs server-rendered HTML (crawl template server if primary server renders Markdown client-side).
- Exit codes: `0` clean, `1` broken/missing/unlinked/unreachable start page, `2` bad usage.
- Fixes: link explicit pages (`wireframes/index.html`) not bare folders; only fragments starting with a letter are checked (`missing anchor`); link or delete `unlinked file` hits.

## Visual evidence

- Capture before/after screenshots for visual changes to existing pages (wide + narrow viewports e.g. 1440 and 800 px, plus scrolled sticky/anchor states) and capture every new page.
- Wireframes, `patterns.html` and diagrams have sticky/fixed elements, so use `ux-flow-implementation`'s `audit-screen.ts --shots --full-page` ([checking a page](design-language.md#checking-a-page), [rendering for inspection](diagrams.md#rendering-for-inspection)). Plain full-page captures work for template-server Markdown pages (check custom site chrome first).
- Open every screenshot before reporting (overflow, overlap, clipping, mismatched callouts, unstyled pages), keep images in `<local>/shots/<unit-key>/` (never commit), and report inspected vs automated-only coverage (spot-check ≥1 page per flow group if unable to inspect all).

## Privacy

- Keep private hostnames, loopback/dev-proxy URLs, local absolute paths and credentials out of `<docs>` (use relative links; derive preview URLs from running services at report time). Scan `<state>` for credentials before committing.
- Before committing and before the Phase 9 report, scan `<docs>/ux-flows` (generated diagrams included) and review every hit: `rg -n '127\.0\.0\.1|localhost|/Users/|/home/|/private/' <docs>/ux-flows` plus the project's private-domain list (in public projects also scan for tracker host and `#<number>`). Confirm `git ls-files '<docs>/ux-flows/*.delivery.json'` prints nothing.

## Reporting

Include in the owner report:

- [Owner preview](#owner-preview) URLs (docs index, wireframe index, each new/changed page) read from the running stack with last-check status—list local-only URL only as a secondary link, or state the preview blocker and exact setup step.
- Direct URL pattern (e.g. `<origin>/ux-flows/wireframes/<key>.html`), short `<docs>/ux-flows/` tree, and offline caveats (relative HTML/diagrams work; `/` root links fail; Markdown opens unrendered).
- Exact server restart command (plus owner-preview manifest, start and copy commands) and verification summary lines (lint, crawl, docs-site tests/direct checks, privacy scan, delivery-receipt check, visual inspection coverage).
