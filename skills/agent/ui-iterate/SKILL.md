---
name: ui-iterate
description: Use when rapidly iterating on UI polish, spacing, alignment, styling, or component adjustments with live visual feedback from screenshots, including preview-first edit-capture-show loops before committing or deploying.
author: alexgorbatchev
metadata:
  created_on: 2026-12-18 10:55
  last_modified: 2026-12-18 11:18
  status: current
---

Iterate on visual changes in a tight edit-capture-show loop and hold full test suites, commits, pushes, and deployments until the user signs off on the rendered preview. Take full advantage of available UI design, capture, and visual-validation skills and workflows throughout the loop rather than coupling to a fixed checklist.

## Fast iteration loop

Repeat until the user approves the rendered result (for example, "lgtm"):

1. **Make the targeted edit.** Change only what addresses the current visual note, and check sibling surfaces sharing the same component or pattern so the UI stays consistent. Keep edits uncommitted in the working tree during iteration.
2. **Use the fastest local render path.** Prefer the project's component workbench (such as Storybook) or local dev server with a headless capture script over full test suites or staging/production deploys. Bind a free local port, tear down the capture server on exit, and keep preview captures in scratch storage outside the repository. Run only fast formatting or type checks when needed to render.
3. **Capture before and after in real user context.** Keep a matched before screenshot (captured before the first edit, or the prior round's screenshot) and capture the after screenshot under the same theme (dark or light), display scale (2x), viewport width, and realistic data density from the user's screenshots or active view. When checking alignment across repeated items (grids, calendars, lists, tables), capture the full surrounding container with varied data (mixed digit widths, empty or zero states, stacked rows) rather than an isolated cell.
4. **Validate via subagent screenshot review before showing.** Pass both the before and after screenshots plus the intended visual change to a fresh subagent for review; instruct it to evaluate the rendered images directly without reading source code to minimize token waste (taking advantage of any available visual-review or screenshot-comparison skills), and to perform an overall UI review of the full screenshot—not just the narrow edit—calling out broader visual defects and suggesting improvements. Fix confirmed regressions (clipped glyphs or descenders, misaligned columns, unbalanced whitespace, broken contrast, dead states) and re-capture before showing the preview to the user; surface worthwhile broader suggestions alongside the preview.
5. **Show, never describe.** Embed the rendered screenshot inline in the reply with one concise sentence stating what changed. Never describe a visual adjustment in prose when you can show the rendered image. Note explicitly that commit and deploy are held pending approval.

## Parallel upstream UI fixes

When visual inspection exposes a bug in an owned upstream UI kit or design-system repository (such as clipping, spacing tokens, or shared component alignment), delegate that fix and release to a background worker while continuing local UI iteration in the foreground. Pull in the published release once the user signs off and normal delivery resumes.
