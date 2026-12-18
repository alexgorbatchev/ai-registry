---
name: ui-iterate
description: Use when rapidly iterating on UI polish, spacing, alignment, styling, or component adjustments with live visual feedback from screenshots, including preview-first edit-capture-show loops before committing or deploying.
author: alexgorbatchev
metadata:
  created_on: 2026-12-18 10:55
  last_modified: 2026-12-18 10:55
  status: current
---

Iterate on visual changes in a tight edit-capture-show loop and hold full test suites, commits, pushes, and deployments until the user signs off on the rendered preview.

Load `ui-fidelity` for component alignment, state, and visual design standards, and `programming` before editing project code and for final verification, commit, and deployment. If either skill is unavailable, follow the repository's local guides and required checks. This skill governs the interactive visual-feedback cadence; it does not replace full acceptance testing before shipping.

## Fast iteration loop

Repeat until the user approves the rendered result (for example, "lgtm"):

1. **Make the targeted edit.** Change only what addresses the current visual note, and check sibling surfaces sharing the same component or pattern so the UI stays consistent. Keep all edits uncommitted in the working tree during iteration.
2. **Use the fastest local render path.** Prefer the project's component workbench (such as Storybook) or local dev server with a headless capture script over full test suites or staging/production deploys. Bind a free local port and clean up the server process on exit. Run only fast formatting or type checks when needed to render.
3. **Capture in real user context.** Match the theme (dark or light), display scale (2x), viewport width, and realistic data density from the user's screenshots or active view. When checking alignment across repeated items (grids, calendars, lists, tables), capture the full surrounding container with varied data (mixed digit widths, empty or zero states, stacked rows) rather than an isolated cell.
4. **Self-inspect before showing.** Open the captured image yourself first. Fix obvious regressions (clipped glyphs or descenders, misaligned columns, unbalanced whitespace, broken contrast) before presenting.
5. **Show, never describe.** Embed the rendered screenshot inline in the reply with one concise sentence stating what changed. Never describe a visual adjustment in prose when you can show the rendered image. Note explicitly that commit and deploy are held pending approval.

## Parallel upstream UI fixes

When visual inspection exposes a bug in an owned upstream UI kit or design-system repository (such as clipping, spacing tokens, or shared component alignment), delegate that fix, regression test, and release to a background worker while continuing local UI iteration in the foreground. Once the upstream version is published, bump the dependency in the app before final verification.

## Ship once on sign-off

After the user approves the preview:

1. Pull in any completed upstream UI-kit bump.
2. Update story or test assertions affected by the approved visual changes.
3. Run the repository's full required checks (`programming`), then commit, push, and execute any authorized deployment and live verification once.
4. Clean up temporary capture servers and ports; leave scratch preview files out of the commit.
