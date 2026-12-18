---
name: ui-iterate
description: Use when the user requests interactive UI polish with screenshot feedback between edits, including preview-first approval of spacing, alignment, styling, or component adjustments.
author: alexgorbatchev
metadata:
  created_on: 2026-12-18 10:55
  last_modified: 2026-12-18 12:00
  status: current
---

Iterate on visual changes with the user in a tight baseline-edit-capture-show loop, temporarily holding full test suites, commits, pushes, and deployments until the user signs off on the rendered preview. Take full advantage of available UI design, capture, and visual-validation skills and workflows before the steps that need them.

Apply this loop only to interactive visual-polish requests where the user is reviewing previews in-session. Do not pause autonomous or queued tickets, one-shot "fix and ship" requests, or structured multi-flow redesigns for preview approval, and do not edit files or trigger releases for review-only requests. During the loop, this skill overrides only the full-check and integration cadence; it does not replace final functional or acceptance checks before shipping.

## Fast iteration loop

Before the first edit, capture and keep the initial baseline screenshot (if missed, recover it from the pre-change revision in an isolated copy; label any user-supplied screenshot as such; for brand-new UI with no prior view, note its absence without fabricating one). Then repeat until the user approves the rendered result (for example, "lgtm"):

1. **Make the targeted edit.** Change only what addresses the current visual note, and check sibling surfaces sharing the same component or pattern so the UI stays consistent. Keep this task's edits uncommitted in the working tree during iteration.
2. **Use the fastest local render path.** Prefer the project's component workbench (such as Storybook), local dev server, or local app build with established capture tooling (avoid hand-rolled wrappers, and capture only isolated task-launched instances—never the user's live desktop). When running a local server, bind a free local port and stop it after each capture (including on failure). Store captures in git-ignored scratch or artifact storage (never tracked in Git) and keep displayed images intact so links stay valid. Run only fast formatting or type checks needed to render. If local rendering is blocked, report the exact blocker without claiming visual verification.
3. **Capture the matched after state in real user context.** Match the before baseline's theme (dark or light), display scale (matching the user's view; default to 2x on HiDPI targets when unspecified), viewport or window size, and realistic data density, keeping the initial baseline for cumulative comparison and the prior round's screenshot for step-by-step comparison. When checking alignment across repeated items (grids, calendars, lists, tables), capture the full surrounding container with varied data (mixed digit widths, empty or zero states, stacked rows) rather than an isolated cell; capture affected sibling surfaces when editing a shared component.
4. **Validate via blind subagent screenshot review before showing.** Open the captured images yourself, then pass only the matched before (when present) and after screenshots, viewport/theme context, and applicable design rules—without source code, diffs, or stated intent—to a fresh subagent. Instruct it to evaluate the rendered images directly without reading repository source code (using only image-inspection or comparison tools that do not read source) and to perform an overall UI review of the full screenshot, calling out broader visual defects and suggesting improvements. Fix confirmed regressions (clipped glyphs or descenders, misaligned columns, unbalanced whitespace, broken contrast, broken empty/loading/disabled states), re-capture, and re-review with a fresh subagent before showing (cap at two fix-and-recheck passes before showing the current render and escalating). Surface worthwhile optional suggestions alongside the preview without making unrequested edits. If a vision-capable subagent cannot run, report that gap alongside your own inspection.
5. **Show before and after, never prose.** Present clearly labeled **Before** (when present) and **After** screenshots inline when the harness supports it (otherwise via accessible image attachments or links), alongside a concise summary of what changed, any worthwhile broader suggestions, and the exact remaining steps held pending approval. Never describe a visual adjustment in prose when you can show the rendered image.

Once the user approves the preview, exit this loop and resume normal delivery. If the user stops without approving, stop any temporary capture processes and leave uncommitted edits untouched unless instructed otherwise.

## Parallel upstream UI fixes

When visual inspection exposes a clear, confirmed bug in an owned upstream UI kit or design-system repository (such as clipping or shared component alignment; escalate breaking or design-token changes to the user) that is independent of the remaining local edits, delegate the fix—and its release only when authorized and no publication limit applies—to a background worker if supported; otherwise handle it sequentially or report the blocker. Preserve any publication hold, pull in the completed fix before finalizing, remove temporary local workarounds, and re-capture and re-verify any view whose appearance it affects.
