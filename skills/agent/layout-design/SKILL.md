---
name: layout-design
description: Use when redesigning, optimizing, or reviewing interface layouts, including dense tool interfaces, control placement, wasted space, visual hierarchy, responsive composition, and iterative layout variants within an existing design system.
author: alexgorbatchev
metadata:
  created_on: 2026-11-11 14:59
  last_modified: 2026-12-01 10:58
  status: current
---

Optimize the interface around the user's work rather than current component boxes; preserve its visual language while reconsidering proportions, grouping, and placement.

This skill owns layout decisions and visual critique. It does not authorize implementation from a review-only request or expand a layout task into new product behavior; pure illustration, branding, and image generation are out of scope. Engineering validation, screenshot capture and delivery, task tracking, and integration belong to `programming` and the applicable capture skill (if unavailable, consult project instructions and capture-tool docs; report missing evidence without claiming visual acceptance).

## Establish constraints

1. Identify the deliverable (critique, visual exploration, or implemented UI). Honor explicit limits such as exploration without tests without treating them as proof of functional correctness or carrying them into production implementation.
2. Inspect the rendered interface and component/theme source; start from the existing design vocabulary unless a visual-language change was requested.
3. Derive primary tasks, frequent/occasional actions, readouts, and dev utilities from existing behavior and feedback. Do not invent features or data to improve a composition; label illustrative content and proposed controls.
4. Identify the accepted baseline, target viewports, representative content, and concrete complaint, stating the intended improvement in observable terms. Ask only for missing decisions that materially change the design; otherwise proceed with stated assumptions.

## Compose for task and space

- Allocate space to the primary working area first; compare side-by-side vs stacked layouts by remaining content width and height (a shorter toolbar loses if side panels starve the workspace).
- Place controls with the object or readout they affect inside clear groups; eliminate floating buttons, orphan labels, and catch-all utility bars.
- Preserve design tokens, not accidental component dimensions — resize, reorient, and reflow instead of moving the same oversized boxes around.
- Align group edges and label baselines on a shared grid (intrinsic sizing for content, bounded sizing for controls, flexible space for the workspace). Audit fixed widths, stretched rows, nested padding, and `space-between` for unexplained voids; remove wrapper gaps at intended edges while keeping legitimate empty states and internal padding.
- Size controls consistently by role while preserving usable pointer/touch targets and visible keyboard focus when increasing density.
- Size groups for real labels and states: reflow or regroup before shrinking text or truncating ordinary action names; reserve truncation for genuinely variable content with access to the full value.
- Keep units, selected values, toggles, and actions consistently labeled and visually distinct; carry group borders and shared separators cleanly through their intended span.
- Keep occasional and dev-only controls accessible via existing disclosure patterns without hiding frequent actions to improve a screenshot.
- Preserve contrast, selected/disabled distinctions, and non-color state cues; never fabricate persistent colors or states the underlying model cannot support.

## Iterate on the accepted direction

- Keep the user's selected structure and version names as baseline; change only the discussed aspects instead of restarting the composition, and track each specific critique through the next render.
- For requested variants, vary meaningful structural decisions (placement, orientation, space allocation) while holding theme, data, viewport, and state comparable; repair weak candidates before presenting.
- Separate visual exploration from implementation evidence: explicitly note in the handout when static markup, browser-only rearrangements, or illustrative controls do not prove component lifecycle, persistence, or compatibility.

## Review and deliver

Inspect actual captured images (not just source or DOM dimensions) against the baseline and requested improvement, in order: (1) whole composition and workspace share, (2) group alignment, ownership, and borders, (3) label readability, control sizing, focus, and state clarity, and (4) narrow viewports, long content, empty/populated, and selected/disabled states. Re-check the whole composition after local fixes, recapture, and inspect the final images — rendering, screenshot creation, or a passing build does not establish visual acceptance.

For review-only work, report concrete defects and proposed fixes without editing. For authorized implementation, repair clear in-scope defects and escalate product tradeoffs. If rendering is blocked, continue useful source work, state what could not be inspected, and never mark the design visually verified.

Deliver comparable final visual evidence through the project's delivery workflow with stable variant names and the chosen baseline identified, explaining the key decisions, remaining tradeoffs, study vs implemented status, and visual vs functional check status. Never bury a screenshot behind a claim that it was reviewed.
