# Wireframe design language

- [Purpose and limits](#purpose-and-limits)
- [Files](#files)
- [Tokens](#tokens)
- [Layout](#layout)
- [Page anatomy](#page-anatomy)
- [The sticky key](#the-sticky-key)
- [Legend](#legend)
- [Steps and callouts](#steps-and-callouts)
- [Vocabulary](#vocabulary)
- [Menus](#menus)
- [Bars](#bars)
- [The index page](#the-index-page)
- [The pattern page](#the-pattern-page)
- [Drawing errors and proposal errors](#drawing-errors-and-proposal-errors)
- [Checking a page](#checking-a-page)

Examples use an invented reporting app and are illustrative only.

## Purpose and limits

A wireframe page is low-fidelity static HTML illustrating a written proposal step by step; it does not specify pixels.

- Static HTML plus the shared stylesheet only: no JavaScript, no external resources (scripts, fonts, stylesheets, CDNs), no images. Draw icons/controls with text and Unicode glyphs (`☑ ☐ ◉ ○ ⋯ ▾ ›`).
- Depict the proposal faithfully without inventing steps or controls; classify gaps/contradictions under [Drawing errors and proposal errors](#drawing-errors-and-proposal-errors).
- Use invented names and numbers only (no real people, customer data, private hostnames, local paths or loopback addresses).
- Keep the template's verbatim disclaimer under the TLDR (`Low-fidelity wireframe. Layout, names and numbers are illustrative; the redesign ticket's acceptance criteria are authoritative.`). Ticket acceptance criteria win over any disagreeing wireframe.

## Files

- `wireframes/wireframe.css` (from [wireframe.css](../assets/templates/wireframe.css)) is the single shared stylesheet. Every page (`<key>.html`, `index.html`, `patterns.html`) links `<link rel="stylesheet" href="wireframe.css">`. Never paste stylesheet blocks (`/* wireframe-css … */` fails `copied-block`).
- Put page-specific CSS in a short `<style>` after the link; move rules needed by a second page into `wireframe.css`.
- Never redefine any top-level `:root` token from `wireframe.css` in a page (`token-redefined`). Change tokens in `wireframe.css`, then lint and screenshot every page.
- Keep `--key-h` out of `wireframe.css`'s top-level `:root` (set it only inside media queries there) so pages whose key band wraps differently (like `patterns.html`) can override it.
- Palette is dark; use `var(--…)` tokens everywhere (page `<style>`, inline styles, legend swatches), never color literals.
- Upgrading a pre-dark folder (since `scaffold-flow.ts` never overwrites `wireframe.css`): replace `wireframe.css` from the template, replace each page's legend from [flow-wireframe.html](../assets/templates/flow-wireframe.html), replace color literals with tokens, then lint and screenshot every page.
- Serve with `text/css` per [publishing](publishing.md#serving).

## Tokens

All dark-palette and font tokens live in [wireframe.css](../assets/templates/wireframe.css) `:root` (`color-scheme: dark`). Non-obvious token rules:

- Text pairs meet WCAG AA (4.5:1) except `--faint` (intentionally dimmed rows); preserve AA contrast when adding/changing tokens. `--chgbg` is orange to stay distinct from `--okbg` and `--warnbg`.
- **Fonts:** `--font` prefers locally installed Maple Mono (no `@font-face` or web fonts); measure/screenshot on a machine with Maple Mono installed or note its absence in the report. Every `font-family` or `font` shorthand must use `var(--font)` (or CSS-wide `inherit`), enforced by `font-family`.
- **Key-band height (`--key-h`):** monospace text wraps wider than proportional text, so measure `.key` height whenever legend entries, contents nav or font change:
  1. Open the served page at 1440, 1100 and 800 px wide and read `document.querySelector('.key').offsetHeight`.
  2. Divide by 16 px/rem and round up to the next `0.1rem`.
  3. Override in the page's `<style>` wherever it differs from `wireframe.css` defaults (pattern page always overrides because its band includes `nav.toc`):

| Width | Stylesheet default | Page override selector | Template defaults (flow / pattern) |
| --- | --- | --- | --- |
| >1400 px (measure at 1440) | `html { scroll-padding-top: calc(var(--key-h, 3.5rem) + 10px) }` | `:root { --key-h }` | `3.5rem` / `6.1rem` |
| 901–1400 px (measure at 1100) | `@media (max-width: 1400px) { :root { --key-h } }` | same media query | `5rem` / `7.5rem` |
| ≤900 px (measure at 800) | `@media (max-width: 900px) { :root { --key-h } }` | same media query | `2.1rem` / `3.4rem` |

Change `wireframe.css` defaults only when every un-overridden flow page measures the new value.

## Layout

- Use full window width: never set `max-width` on `main` (`layout-cap`) or fixed widths on `.win`.
- `.step` uses `minmax(0, 1fr) clamp(15rem, 40%, 48rem)` (collapses to 1 column ≤900 px). `.step.pat` uses `minmax(0, 1fr) clamp(18rem, 54%, 56rem)` with sticky left mockup (`top: calc(var(--key-h, 3.5rem) + 12px)`, static ≤900 px).
- Cap prose width at `72rem` on `header.page p`, `.decide`, and `section.full > p` (must stay scoped to `section.full` so `.app.full` mockups are unaffected).
- Each `.step` has exactly one mockup element and one `.cap` as direct children; wrap multiple windows (e.g. before/after) in one `<div>`.

## Page anatomy

Start from [flow-wireframe.html](../assets/templates/flow-wireframe.html) and name the file `<key>.html` (the linter derives the flow key from the filename):

1. `header.page`:
   - `nav.top` links in order: `← All flows` (`index.html`), `Today's flow diagram` (`../<key>-current.html`), `Proposed flow diagram` (`../<key>-proposed.html`), `Written proposal` (`../proposals/<key>.md`), then the ticket (`<span class="muted">Redesign ticket: not filed yet</span>` before filing, replaced per [Linking the ticket](proposals-and-tickets.md#linking-the-ticket) with `<a href="<url>">Redesign ticket <label></a>` or `"tracked privately"` in public projects);
   - one `h1` (flow title), `<p><b>TLDR:</b> …</p>` (one sentence), and the disclaimer.
2. `div.key` immediately after `header.page`.
3. `main` with 4–8 `section.step` blocks in proposal order, each with a stable kebab-case `id`.
4. Final `section.changes` inside `main`: `Removed`, `New`, `Kept`, `Backend work`, plus `Merged`/`Changed` when applicable (3–6 short bullets each).

## The sticky key

- CSS only, no JS. Keep the inner `<div>` inside `.key` (`@container scroll-state(stuck: top)` styles descendants only). Do not emulate the stuck shadow with script in browsers lacking scroll-state queries.
- Place `.key` immediately after `header.page` (`header.page:has(+ .key)` removes the double border).
- Re-measure `--key-h` ([Tokens](#tokens)) whenever band height changes so anchor jumps (`scroll-padding-top`) do not land under the pinned bar. At ≤900 px, `.legend` and `.toc` stay single-row and scroll horizontally.
- Every page with steps requires `.legend` inside `.key` (`legend`).

## Legend

Copy the `.legend` block verbatim from [flow-wireframe.html](../assets/templates/flow-wireframe.html) into every flow page and `patterns.html`:

- Keep all 8 built-in entries on every flow page even if a page uses fewer, keeping `--key-h` uniform.
- Any new visual convention (tint, line style, glyph with meaning) must be added as a swatch to every page using it, followed by re-measuring `--key-h` (the linter only checks built-in conventions).
- Any entry explaining a color must name every meaning that color has on the page (e.g. red `--bad` = destructive action, error/failure, or `del` before-value; linter enforces red via `legend-color`, check other colors manually).

## Steps and callouts

Mockup structure (see [flow-wireframe.html](../assets/templates/flow-wireframe.html)):

- `.win` frame → `.bar` bold location → `.app` (`.side` with `.on` active item + `.work`), `.app.dock3` (adds 270 px `.dock`), or `.app.full` (no sidebar). Blocking dialogs replace `.app` with `.scrim > .dlg`; toasts sit in `.toastrow` after `.app` inside `.win`. Non-web apps use their own frame while keeping classes and legend meanings.
- Set `table.t` column widths with `style="width:N%"` on `th`; end truncated lists with `<tr class="dim"><td colspan="…">… N more rows</td></tr>`.

Caption (`.cap`):

- `h2` `"N. Step name"` (position on page), optional `<p>` summary, then `<ol>` of `<li><span class="n">k</span> …</li>` restarting at 1 per step. Every mockup `.n` marker and caption `<li>` must pair 1-to-1 (`callout`).
- End with `p.fixes`: `"Fixes <finding citations> · Backend: <work>"`. Across the page, `Fixes` lines must cite exactly the findings under the redesign ticket's `Resolves:` ([Tickets resolved](proposals-and-tickets.md#the-proposal)); verify with `ticket-criteria.ts fixes`.
- Make every step standalone: state what stays unchanged and name existing entry points a new one supplements; never rely on a later step to explain an earlier one.

## Vocabulary

Legend conventions and their constraints (markup shown in templates and `wireframe.css`):

| Convention | Markup | Rules |
| --- | --- | --- |
| Toast | `.toastrow > .toast` (one sentence + `<a>` links) | Links only (`Undo`, `Show`). Never a decision (`.btn`, `button`, `input`, `select` fail `toast-action`), never lists to keep (like failure details), never covers a primary action |
| Popover / menu | `.popover` (and `.menu`) with first child `<i class="caret-dn\|up\|lf\|rt">` + `.from` opener line | Caret required on every popover, menu and submenu (`.menu` inside `.popover` uses the card's); draw trigger in same `.win` with `.open` (submenu trigger = parent row); never cover trigger. Compute caret inline offset (`left`/`right` for `dn`/`up`, `top` for `lf`/`rt`) = `trigger center − popover edge − 6 px`, measured in browser |
| Docked panel | `.app.dock3` + `.dock` (`h3`, `.fld`, `.ft`) | Footer order: Cancel, then effect-named primary button |
| Dimmed backdrop | `.scrim > .dlg` (`.hd`, `.body`, `.ft`) | Blocking dialogs only—never panels or popovers |
| Selected / changed / cursor | `tr.sel` / `tr.flash`, `td.chg` / `tr.focus` | `flash`/`chg` only after a write lands, never for selection; one `tr.focus` per table |

Non-obvious utility-class quirks (see `wireframe.css` for full class list):

- `.selbar` is a placeholder until the pattern reference's `BAR-n` rules decide bar layout ([Bars](#bars)).
- `.btn.off` shows its disabled reason beside it.
- `.in.changed.focusring` must rely on `wireframe.css`'s rule (page-local copies lose the focus ring under `.in.changed`).
- `.fld` is a 2-column grid taking **exactly two direct children** (label `span` + control `span`); wrap multiple controls and any `.n` callout inside that second `span`.

## Menus

See [patterns.html](../assets/templates/patterns.html) for reference markup:

- First row is the wholly bold target header naming the actionable count (excluding items filtered out by selection rules, e.g. `"9 reports · 3 hidden, not included"`), with every item count matching; no separator needed after it.
- Group headings use `.lbl` and label **two or more items** (`MENU-2`); a lone item joins its closest group. Only the destructive last item stands alone after `.sep`, without a heading, in `color: var(--bad)`. If context hides items leaving a lone item in a group, drop its heading and keep it after `.sep`. (Use `.lbl` or a preceding `.sep` for muted headings so `menu-heading` distinguishes them from disabled items.)
- Disabled items stay visible as `.row.muted` with reason after `.sp`. Accelerators sit right-aligned (`.sp` then `<kbd>`); items requiring further input end with `…`.
- Keep group order fixed across selection sizes (hide/disable rather than reorder). Menus and submenus follow popover rules (caret, `.from`, `.open` trigger/parent row).

## Bars

- Draw selection summary and command/shortcut bars identically on every page per `patterns.md` section 2.2 (`BAR-n`), replacing the template's `.selbar` placeholder if the reference moves or removes it.
- Size status/summary lines for worst realistic cases at each acceptance width (3–4 digit counts, real labels, narrowest width beside a docked panel) and state truncation priority: counts never truncate; secondary totals truncate before links shorten or controls drop.

## The index page

`wireframes/index.html` (from [wireframes-index.html](../assets/templates/wireframes-index.html)) links `wireframe.css` and has no steps, legend or key band:

- Keep `<h2 id="conflicts">` unchanged (every `"Open conflict"` banner links `index.html#conflicts`). Remove items as `patterns.md` settles them; once none remain, replace `.card.warn` with `<p>None open. Each settled conflict is recorded in the <a href="patterns.html#decision-log">decision log</a>.</p>`.
- Each `.card` link text must match its flow page's `h1` verbatim (`index-card-name`); replace `{{TLDR_ONE_SENTENCE}}` with the flow's TLDR. Add the ticket link after filing (omitted in public projects). Until the proposed diagram renders, replace its Diagram link with `<span class="muted">Diagram: not generated yet</span>` ([publishing](publishing.md#the-docs-index)).
- Preserve `<!-- flow cards: scaffold-flow.ts inserts new cards above this line -->` verbatim; move cards into other group grids by hand.

## The pattern page

`wireframes/patterns.html` (from [patterns.html](../assets/templates/patterns.html); content owned by [pattern reference](pattern-reference.md)):

- Header has `nav.top` (`← All flows`, `Full text of the reference`), `h1`, intro, `.decide#product-decisions` (`<li><b>O1 Question. Decided|Recommended:</b> summary</li>`), and revision disclaimer.
- Key band holds `.legend` plus `nav.toc` (`Patterns:` and `Tables:` links to section IDs labelled with `patterns.md` section numbers); always override `--key-h` in `<style>` and re-measure on changes.
- One `section.step.pat` (stable `id`) per applicable section 2 pattern in `patterns.md` order (`h2` section number + name, when-to-use `<p>`, `ol.rules` starting with bold rule ID + optional `.n`, `.fixes` notes).
- Tables (`#keyboard-map`, `#decision-log` with `tr.grp` rows, `#contracts`) sit in `section.full` using `table.t.ref` with `<colgroup>` (cells wrap).

## Drawing errors and proposal errors

Classify before fixing:

- **Drawing error** (page diverges from proposal/reference, e.g. detached popover, missing legend/menu item): fix the drawing.
- **Proposal error** (drawing faithfully reflects a proposal conflicting with reference or another flow): keep the drawing, add `<div class="banner">Open conflict: … <a href="index.html#conflicts">See conflicts</a></div>` at the top of the step's `.cap` (outside the mockup), record it in `index.html#conflicts`, and raise it as a pattern-reference decision/exception for Phase 8.

After finding one mistake, search every page for the same class of mistake before re-linting. When someone reports a cross-page inconsistency, count how many pages draw each variant before answering, report the spread, log it on `#conflicts` with a recommendation, and settle it in `patterns.md`, never in a single page.

## Checking a page

1. **Lint the whole folder** (needed for multi-stylesheet and cross-page fragment checks):

   ```bash
   bun <skill>/scripts/lint-wireframes.ts --site-root <docs> <docs>/ux-flows/wireframes
   ```

   Always pass `--site-root <docs>` so root-relative links like `/` are checked; exits 1 on errors (run with `--help` for flags). Fix every error. The `nav-ticket` warning is expected only before filing and in public projects.
2. **Manual grep for unlinted hazards** (scripts, images, external resources, loopback, local paths, private hostnames, real names):

   ```bash
   rg -n -e '<script' -e '<img' -e 'localhost' -e '127\.0\.0\.1' <docs>/ux-flows/wireframes
   ```

3. **Visual check on served pages:**
   - Serve docs ([publishing](publishing.md#serving)) and verify HTTP 200.
   - Capture at 1440 and 800 px with `ux-flow-implementation`'s `audit-screen.ts --url <page-url> --viewport 1440x900 --viewport 800x900 --color-scheme light --shots <local>/shots/<unit-key> --state <page-slug> --full-page` (scroll-stop frames + static whole-page image avoid sticky key-band / `.step.pat` overpainting). Open every image; ignore `audit-screen.ts`'s app-a11y exit 1 and fix wireframe visual defects: overflow, overlap, clipped text, misplaced callouts, detached/covering popovers, toasts covering primary actions.
   - Scroll down one screen to verify the sticky key band and shadow, and follow one step anchor link to verify heading clearance below the band.
   - Use element-cropped window screenshots to verify pixel-level caret and popover offsets.

Ignore dev-server/browser-tool overlays. After any `wireframe.css` edit, re-lint and visually re-check every page.
