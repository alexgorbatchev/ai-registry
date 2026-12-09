# Visual QA of screenshots

Apply this to every app screenshot an implementation run captures, and to UX reviews that route here. `programming`'s UI evidence workflow requires accepting screenshots only through a blind review and forbids signing off your own; this file defines how that runs per wave. Reviewing through a ticket's lens misses persistent chrome defects across frames, while conformance-only review passes defective rules.

## Captures

- Capture each affected screen at 320×640, 390×844 and 1440×900 CSS px in light and dark themes. [audit-screen.ts](../scripts/audit-screen.ts) with `--shots` captures, names and audits the full matrix in one command.
- Capture viewport-sized frames at scroll stops (top, one per visible band between sticky/fixed top and bottom bars, bottom) named `<state>-<phase>-<width>-<theme>-<NN>of<NN>.png` (`<state>` lowercase hyphenated slug, `<phase>` `before` or `after`). Never use a plain full-page screenshot of a live page as evidence: sticky/fixed bars paint at their first-viewport position over lower content.
- Take stops on whatever scrolls the content. `audit-screen.ts` scrolls the nearest scrolling ancestor of `--content` (else `main`), or when the document does not scroll, the widest scrolling element taller than half the viewport (inside content, or anywhere without `--content`/`main`); content that fits stays with the document even beside a scrolling sidebar. Each report's `frames.scroller` names what scrolled; a lone `01of01` frame on a tall screen means the stops missed the content scroller—rerun with `--content`.
- Add a whole-page image only when needed, with sticky/fixed elements made static (`--full-page`, named `<state>-<phase>-<width>-<theme>-full-static.png`; omitted for container-scrolled pages). It supplements viewport frames, never replaces them.
- Hide development overlays with `--ignore` so they stay out of screenshots and audits.
- After rebuilding or restarting the app, close the browser session and open a fresh one before capturing: surviving sessions can serve stale dev-server modules across reloads.
- Open every image before relying on it; a saved file or passing check is not an inspected screenshot.

## Whole-frame checklist

Check the whole image, not only the changed region. Blind reviews cite and justify these keys:

1. **affordance:** every control reads as a control (border, fill or conventional icon distinct from text); nothing inert looks clickable.
2. **alignment:** controls on one row share a centre line; stacked items share a left edge.
3. **sizing:** sibling controls of one kind share a height; stacked buttons share a width unless difference carries meaning.
4. **space:** no empty bands, oversized padding, or content squeezed beside idle space.
5. **clipping:** no cut-off or overlapping text, off-screen controls, or horizontal page scroll.
6. **wording:** text naming a control uses its exact label; nothing is said twice in one view.
7. **contrast:** text ≥ 4.5:1 (3:1 large text); control boundaries and focus indicators ≥ 3:1 against surroundings. Measure rather than judging by eye (dark-theme borders that look acceptable can measure 1.2:1).

Items 8–10 judge the design itself, apply even when design rules require what they find, and must be accounted for in every frame (finding or note), even frames failing other items:

8. **redundancy:** no two visible controls reach the same outcome (e.g. separate whole-item, picker and region buttons beside an inline select-and-act path).
9. **density:** measured whitespace fits its content: top-to-first-actionable height, content column share of viewport, and each gutter/margin (e.g. a wide reserved badge column or narrow centred column with empty side bands). Cite the numbers.
10. **hidden:** primary content (replies, answers, history) shows without expanding; a disclosure is a finding unless what it hides is secondary and long.

**Rule challenges.** When a finding exists because the screen follows a design rule, record `challenge` naming the rule and proposed change so triage routes it to the rule's owner.

## Measuring

Run `audit-screen.ts` on every captured state (defaults cover the full matrix in both themes; see `--help` for flags):

```bash
bun <skill>/scripts/audit-screen.ts --session <session> --shots <shots-dir> --state <state> --phase after --ignore '<overlay selector>' > <shots-dir>/<state>-after-audit.json
```

Keep the JSON beside the frames so the blind reviewer reads its density measurements.

- **Settle wait:** waits until each cell holds still in its requested color scheme for 200 ms (matching media query, no finite animation/transition, stable root/body colors and theme attributes) so script-driven theme switches are never measured mid-transition.
- **Failures (exit 1):** outputs `{ failing, screens: [...] }`; exits 1 on text or control-boundary contrast failures, borderless text-only buttons (`borderlessText`), horizontal overflow, touch targets under 24 px without the spacing exception, or sibling control height/centre/left/width mismatches beyond `--tolerance` px (default 1). Confirm reported selectors on the screenshot.
- **Informational lists (non-failing):** `borderlessIcon` (verify conventional icon, item 1), `unresolved` (text over images/gradients; load `agent-snip` and measure rendered pixel/border contrast via `agent-snip image probe --box` `palette` instead of eyeballing), `wideGaps` (margins/gutters wider than `--gap-limit` px, default 32; check item 9).
- **Density block:** measures `--content` (else visible `main`, else `body` excluding header/nav/aside/footer landmarks; fixed elements excluded) for `firstContent.top`, `column` extent and `share`, `columns`, and `gaps`. Pass `--content` when there is no `main` landmark or `main` contains persistent chrome.
- **Session behavior & fallback:** `--session` leaves the session open at the last audited viewport and theme; `--url` opens and closes its own session. Requires `agent-browser`; on non-web platforms capture with `agent-snip` (including `screen capture --adb [SERIAL]` for Android, or `gpui-screenshots` for headless GPUI) under the same names, check dimensions with `image info`, measure rendered palette contrast, ink centers, alignment deltas, and gaps in one pass with `image probe --spec` (plus `image grid`, `image crop`, and `image diff`, which handles mismatched dimensions too) instead of judging purely by eye, record that the DOM audit did not run, and still run the blind review.

## Blind review

Owned by the orchestrator for every wave's after frames (and each Phase 2 UX review unit):

1. **Manifest.** Run `review-frames.ts manifest --out <reviews>/wave-<n>.manifest.json <shots-dir>...`. It lists after frames only under neutral IDs (before/after pairs leak intent) and exits 1 on any missing matrix cell (send the unit back to capture it first).
2. **Reviewer.** Start one fresh independent reviewer per manifest (never the implementing unit or orchestrator) with no tickets, diffs, unit returns or proposals. Brief from [blind-review.md](../assets/blind-review.md) with wave scope, giving only the manifest, `-after-audit.json` files (never before audits), this checklist, the pattern reference and `design.rules`. It runs `review-frames.ts check` until `OK`. If no independent reviewer can run, do not accept the wave—report the blocker and keep tickets open.
3. **Triage.** Rerun `review-frames.ts check`, then assign every finding a `disposition` and `ref`:
   - `fixed` + fixing revision (inside a ticket's change: send back to unit or fix unit, then recapture);
   - `ticket` + new epic ticket number (outside every change: file now with frame and audit output);
   - `duplicate` + existing ticket (after adding the frame to it);
   - `rejected` + reason quoting the settled rule it contradicts.
   Never dismiss a defect for being outside the change, and never reject a finding because a rule requires it. Findings with a `challenge` take `ticket` or `duplicate` only, filed against the rule's owner (pattern reference, project instructions or `design.rules` file) quoting rule and proposed change—changing a rule is a product call routed to the owner.
4. **Gate.** `review-frames.ts check <manifest> <review> --triaged` must print `OK`. Recaptured frames after a fix get a follow-up blind review under a new manifest and fresh reviewer. A ticket is accepted once all its findings are dispositioned and every in-change finding is fixed and re-reviewed clean.

Keep manifests and reviews under `<state>/implementation/reviews/` and record gate results in the run log.

## Chrome review

Persistent chrome (shell, sidebars, headers, panels, toolbars, bars) gets its own blind review every wave after deployment (or against the wave's build if undeployed), before the next wave starts:

1. Capture each `qa.screens` entry with `audit-screen.ts --url <app-url><path> --shots <local>/shots/wave-<n>-chrome --state <screen-name> > <local>/shots/wave-<n>-chrome/<screen-name>-after-audit.json` (behind auth per `deploy.access`, open an authenticated browser session first and pass `--session <name>`).
2. Build its manifest and brief a fresh reviewer with chrome scope.
3. Triage identically and file every chrome defect before the next wave starts so upcoming units pick them up.

## What to do with a defect

- **Inside the change** (unit's ticket, reviewed area, redesigned flow): fix in the same unit and recapture.
- **Outside it:** file through `issue-tracker` in the same wave with screenshot and audit output, and list it in the unit return or triage (in a UX review, record it as a finding of the unit instead). Never leave it only in a report or checkpoint.
