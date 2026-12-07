# Matching a visual reference

## Identify the requested change

Inspect the original at native scale and read the message that accompanied it. Determine whether the image shows the current defect, an annotated change, or the desired outcome. Follow each arrow from its source to its endpoint. An arrow crossing the border of a field can mean “put this control inside the field.” Moving the control closer while leaving it outside still fails.

For an existing correction, follow what the implementing agent changed and what the user said after seeing the result. A later correction may reverse an early idea or narrow it to a particular state. For a localized correction, change the relationships the annotation marks. Preserve surrounding alignment, widths, and spacing unless the requested change requires them to move. For example, moving a heading to the right edge of a chart should leave its numeric column right-aligned. If later feedback changes the width of one value slot, apply it to that slot. Write an observable check that the rejected implementation would fail. A report of passing tests, a merge request, or silence after a change establishes no visual preference.

## Match the reference and candidate

When the reference runs, open it through the entry point the user described. Reproduce the relevant build, renderer, and settings. Show equivalent data, selection, scroll position, viewport, theme, and display scale in the reference and the candidate. Capture the candidate before and after its change. Compare the finished view to the target as well as to the old view. A fixture with regular data may hide a defect that only appears with live samples.

For a port, inventory the in-scope views and user tasks. Include the states in which their behavior or geometry changes, such as first load, long content at a narrow width, a scrolled table, an open menu, or keyboard focus in a dialog. Ensure every required view has a corresponding comparison. Record which features of the reference carry meaning: its hierarchy, available commands, chart marks, data scope, and interaction. For a port between media, carry over the content, hierarchy, grouping, commands, and behavior. Express them using the destination platform’s controls, spacing, selection, and input conventions. For example, a terminal reference can specify exactly which rows, columns, and histories belong in a native GUI without prescribing character-cell layout, box-drawing lines, or text-mode plots. Build those as native tables, dividers, and charts. Preserve visual details the user explicitly requests, such as a typeface or a literal reproduction of the original appearance.

## Check the boundaries the user can see

Start with the whole scene for hierarchy. Then inspect the affected region with enough of its neighbors to see the relationship. In a joined toolbar group, trace the outside frame continuously from first to last control. Check each internal seam, the child padding, outer insets, and divider endpoints. Controls can have equal heights while an extra rounded border still splits the group. Inspect the width just before and after reflow, where a divider can become detached or a target label can disappear.

For a quantitative fidelity target, apply the requested floor to each required scene at matching scale and state. Open the remaining differences and determine their cause. A high whole-window score can coexist with a clipped name, a missing focus ring, or a header shifted relative to its column. Repair consequential differences and recapture the affected scene.

Retain original captures for measurement. For an illustration an agent will load, crop to the relevant relationship first. Keep both endpoints of an alignment or spacing comparison in frame. Resize only while the distinguishing text, stroke, or gap survives at the delivered pixel dimensions. A small overview can establish location and a native-scale crop can establish the edge. Reopen the actual illustration to verify that it still shows the point.

## Verify behavior in the same running view

Choose an observation that distinguishes the intended behavior from the rejected one. For a control that looked permanently selected, exercise pointer and keyboard input with an eligible target, change to an ineligible target, and check both the appearance and the effect. For live plots, observe several refreshes. A still frame records one instant.

Open detached tooltips, submenus, and transient confirmations through the actual controls. For completion feedback, invoke the operation and observe its result in that same session. Reopening the view to capture it can clear the message being checked. When the change depends on installation or operating-system presentation, launch the installed build normally and inspect the actual control, launcher, or tray item at its displayed size.
