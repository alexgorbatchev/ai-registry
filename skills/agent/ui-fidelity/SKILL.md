---
name: ui-fidelity
description: Use when designing, implementing, porting, or reviewing graphical interfaces on web, desktop, or mobile, including component alignment, interaction states, and matching visual references.
author: alexgorbatchev
metadata:
  created_on: 2026-12-07 09:29
  last_modified: 2026-12-18 15:41
  status: current
---

Use the product’s established visual language and platform conventions. Apply the interaction and layout rules below to new work and to every affected surface of an existing product. If the user supplied an image, pointed at another implementation, or requested a port, start with [matching a visual reference](references/reference-matching.md).

## Design around the task

Identify what the user came to do, which object they are working on, and what observable result would tell them they succeeded. Sketch the actual path from entry to completion. Include how they get back to their previous work. In an existing product, start that journey through the ordinary navigation so the design accounts for surrounding controls, history, and persisted state.

Give each rule-bearing component one consistent behavior across its appearances. Reuse a working picker, inspector, chart, or button when the semantics match. For example, the same object should retain its name and identifying icon as the user moves from its list row to its detail view. An overview can show fewer fields while retaining the meaning and units of every field it shares with detail.

The linked illustrations are isolated examples of individual decisions. Open the relevant crop when judging the geometry or state it shows. [Browse all illustrations by UI element](references/illustrations.md).

Load the guidance for the components in that journey. A searchable table that starts background work needs both the collection and command guidance.

- [Commands, forms, and feedback](references/commands.md) for action availability, data entry, settings, confirmations, errors, and long-running operations.
- [Collections and selection](references/collections.md) for lists, tables, finders, trees, inspectors, and navigation through changing data. For tables with measured values, apply the visible ⓘ rule to every measurement header.
- [Data displays](references/data-displays.md) for counts, measurements, quotas, trends, and interactive history.
- For GPUI, use Ely UI Kit. When the interface displays AI agent work, use Ely’s agent and chat components. Read [the GPUI component and interaction guide](references/gpui.md) before choosing controls or designing the activity view.

## Organize the view

Put the current task and its primary object where users can identify them on entry. Name the scope next to the data it qualifies. In a multi-account view, for example, someone who changes accounts should be able to tell which account the visible results belong to while the new data loads. An object-specific action belongs beside the object, a view-wide filter near the collection, and an application-wide preference in settings.

In a desktop application, show the local app’s live CPU percentage and RAM usage in the **top-right corner of the main window’s header or toolbar**, clear of system window controls. Keep the readout visible across views and label its scope, for example **App CPU 2.1% · RAM 84 MB**. Browsing a different host changes the content below while the readout continues to measure the local app and its helpers. Reserve space for both values as they update. [Verify the readout against the app’s process group](references/data-displays.md#verify-the-desktop-apps-own-usage)

Put values people compare into one component with shared headings, aligned rows, and internal separators. Give unrelated tasks separate views. [Compare separate cards with a divided comparison panel](assets/comparison-panels.png) Two panels both titled “Usage” can answer completely different questions if one measures system resources and the other tracks a purchase allowance. Use names and destinations that express the difference. Give the central task the remaining space after navigation and auxiliary controls have been sized.

When the task is to see several targets at once, put a compact summary for each above the shared work area. Keep the same identifying label and comparable measures in each tile. Move detailed controls and secondary histories into drill-down. Try the expected number of targets at normal and narrow widths. Tiles should wrap in a predictable order and keep each target identifiable. At the intended overview size, a user should be able to compare all expected targets without opening each one.

Use typography and placement to communicate reading order. Give an item’s identifying label more prominence than its timestamp, reset date, unit, or tracking metadata. Keep secondary information readable in every supported theme. Explain unfamiliar populated values and distinctions where the user encounters them. If two similar items carry different kinds or statuses, give each a visible information affordance that explains the difference and what it means for the user. Make it work with hover, keyboard focus, and touch where supported. Check a real example of each kind. A label such as “Load” beside “CPU” needs enough context to distinguish what the two readings measure. A path directly below a settings title can identify the settings file without an extra row explaining that it is a settings file. An error that requires a decision deserves an explicit description and recovery action.

### Navigation and return

Give destinations stable names and show which destination is active. A tab changes the displayed view and remains selected until navigation changes it. A command performs work. Moving between tabs, opening a detail pane, or dismissing a dialog should preserve useful context in the originating view. For example, open a result halfway down a filtered list, inspect it, and return. The same query, result, and scroll position should be available if the item still exists.

In a web app, make addressable destinations work on direct entry, reload, and browser Back or Forward. Restore only the state appropriate to that destination and account. In a native app, exercise the equivalent Back or Up path and its keyboard gesture. If a navigation step can lose a draft, make its save or discard behavior clear before the work is lost.

## Choose and align controls

**Actions and navigation.** Give every app-authored action button and navigation tab a recognizable icon beside its visible label, including when the platform’s usual example is text-only. Keep system-owned dialogs under platform control. Keep the same icon for the same operation throughout the product, and keep navigation icon styling uniform within a group—monochrome by default rather than mixing colored and monochrome icons in the same list. Filters and time ranges can use text alone. Conventional standalone glyphs such as Clear and disclosure chevrons need an accessible name and a discoverable meaning. When a control's identity is ambiguous, give it a visible label. A gauge alone cannot tell the user which usage view it opens.

**Groups and state.** Join controls that switch a persistent choice and visibly mark the current choice. Give independent commands such as Save and Cancel separate outlines and a gap even when they share a footer. In a joined group, draw one continuous outside frame with clean internal seams. A second rounded frame around the last member can make it look like an unrelated button. Verify four states independently: where the pointer is, which control has keyboard focus, which choice is selected, and whether a command can run. An idle command with an eligible target should look available without appearing selected. [Compare tabs and commands](assets/selectors-and-actions.png)

**First-line alignment.** Center a leading icon optically on the **first line of the associated text**—aligned to the glyphs rather than raw line-box height, without clipping descenders (`g`, `y`, `p`). Give that line and the icon a common alignment slot. Wrap a long title, then add a subtitle. The icon must stay in the same position relative to the first line in all three cases. For a single-line button or tab, center the icon and label together inside its visible frame. Align inline badges, pills, tags, and smaller units to the surrounding text’s baseline so their text sits on one line rather than box-centering the badge or dropping it onto a new row. [Compare number and unit baselines](assets/baseline-unit.png) [Compare badge and text baselines](assets/baseline-badge.png) [Compare first-line alignment](assets/first-line-icon.png) [Compare optical icon centering](assets/optical-icon-center.png)

**Rhythm and edges.** Give adjacent buttons and pickers matching visible heights, balanced insets, and distinct hit areas. [Compare picker and navigation control heights](assets/navigation-control-heights.png) Check painted outlines and glyphs; nominally equal layout boxes can look uneven. Align sibling headings to the same content edge. In repeated cells or rows (such as calendars, cards, and lists), place indicator icons in fixed grid slots with tabular or fixed-width digits so columns stay vertically aligned across empty, zero, and multi-digit states. [Compare fixed and shifting cell slots](assets/cell-grid-slots.png) Use consistent corner radii across sibling segments on the same strip or timeline. Give labels and values enough space to read as separate elements. Put dividers exactly between the groups they separate, keep row dividers scoped to the content track rather than cutting through row labels, and preserve necessary clearance on either side. Hide an orphan divider when a group collapses. [Inspect the frame and divider at two widths](assets/toolbar-seams-and-collapse.png)

## Adapt to available space and input

When a layout has a sidebar, make its width user-resizable. This includes a navigation sidebar with no inspector. Pick a default that fits representative names and allow a user to reveal a longer one by dragging the inside edge. Give the divider a generous hit area, a resize cursor, and a keyboard-accessible width adjustment. Constrain the split so both panes remain usable. Save the user’s preferred width and restore it after collapse, temporary narrow layouts, and relaunch. Test with two names that differ near the end. Widen the sidebar until both are identifiable, shrink the window, then restore it and reopen the app. [Inspect a sidebar resize beside the desktop app readout](assets/sidebar-and-app-usage.png)

Design the intermediate widths as well as the widest and narrowest layouts. Resize slowly with realistic long titles, the scrollbar visible, and real data loaded. Reflow related controls together. Collapse secondary metadata before the primary label, current target, or essential action clips. Preserve access to displaced controls and keep their names and ordering recognizable. For example, a side inspector can move below a list while retaining the same selected item and a usable scrolling region. Restore the preferred split when space returns. [Follow a selected item into a stacked inspector](assets/responsive-inspector.png)

On keyboard-equipped interfaces, Escape hides the sidebar completely and releases its space to the content. A finder, menu, or editor that owns Escape handles the first press. Test with the sidebar finder open. The first press dismisses the finder, the next hides the sidebar, focus returns to a surviving control, and the visible reopen control restores the chosen width.

Size dialogs to their actual contents and available viewport. A short acknowledgment needs a compact presentation that leaves the work in context. A form must still expose its fields, validation messages, and action row when text grows, the window shrinks, or the on-screen keyboard appears. Carry the product's typography and theme into menus, tooltips, and independently rendered overlays. Open those surfaces to verify them. [Compare a detached tooltip with its surrounding text](assets/detached-tooltip-type.png)

Use controls with the role and behavior their appearance promises. A web navigation destination should retain link behavior, including opening in another tab when appropriate. A button should respond to normal keyboard activation. Provide a visible focus indicator in the supported themes and a logical focus order after a layout change. Keep controls reachable with the supported input methods. A status described on hover also needs a keyboard or touch route where those inputs apply. Expose meaningful names, values, selection, expanded state, and validation to assistive technology. Check the accessible name on a repeated control in context, such as which item an icon-only Remove action affects.

Check text at enlarged system or browser sizes. Read a long label beside a trailing action, then reach the action and read its error message at that size. Let text wrap and containers grow where the user needs the entire text. Check foreground, focus, disabled, and selected treatments against their actual backgrounds in every supported theme. Provide a visible theme control in application settings with System, Light, and Dark choices. Apply a change immediately, including to open overlays, and save the preference in the per-user store. In System mode, change the OS appearance while the app is running. Then choose an explicit theme and relaunch under the opposite OS appearance to verify the override.

Keep a small glyph’s hit area large enough to operate without activating its neighbor. Test the boundary between adjacent targets, including a disclosure control inside a selectable row. Convey essential state with text, shape, or an accessible description in addition to color. If motion communicates updates, preserve the information when reduced motion is enabled.

## Display paths and other long text

Display a filesystem path as one single-line value. Abbreviate the active account’s home directory to `~` and its descendants to `~/…`, resolving home on the host that owns the path. Match a complete directory component. If the home is `/home/lee`, display `/home/lee/docs/report.pdf` as `~/docs/report.pdf` and leave `/home/lee-archive/report.pdf` outside that substitution.

When the displayed path still exceeds its width, clip from the **left** with `...` so the filename and as much distinguishing parent context as possible remain visible. Keep the whole path available for inspection and copying. Test two paths with a long shared prefix and different filenames at a width that forces clipping. Copy one and verify the clipboard contains the complete path. [Compare the distinguishing tails of two clipped paths](assets/path-tail.png) Use content-specific overflow for other strings: readable prose generally keeps its beginning, while a search hit needs to keep the matching fragment visible.

## Load, refresh, and restore state

Run operations that read, write, compute, or wait on external resources asynchronously. Keep immediate input feedback on the UI path. Paint the view and its controls promptly, update each section as useful data arrives, and preserve work the user can already do. Show loading, a successful empty result, partial results, and failure distinctly. For an empty view, distinguish an empty collection from an active filter with no matches; offer the action that addresses the actual cause.

Bind updates to the request and target that produced them. Delay one data source, switch targets, and let the old request finish last. The new view must remain correctly labeled and the old result must never overwrite it. If background work continues, make its status and result reachable for the original target. For externally managed data, change the source while the view is open and verify refresh. Where observation is unavailable, expose freshness and an explicit refresh action.

Persist GUI preferences and restorable state in the product’s per-user store. In an XDG app, user preferences belong under `$XDG_CONFIG_HOME/<app>/` (default `~/.config/<app>/`), and restorable session state under `$XDG_STATE_HOME/<app>/` (default `~/.local/state/<app>/`). A selected theme is a preference. The last selected item and navigation position are session state. Preserve documented locations or migrate existing records when moving them. For sandboxed native apps and web apps, use the platform’s app-scoped storage or the product’s account settings, according to where the state is meant to follow the user.

Document where settings live. Change a preference, resize a pane, select a nested item, then relaunch through the normal entry point. Confirm the intended scope for each saved choice. Remove the saved item and reopen to check the fallback. A missing selection must leave a usable view with valid actions.

## Accept the interface

1. **Inspect the running view.** Capture before and after under matched data, viewport, state, and display scale. For a new view, compare the first working render with the intended layout. Inspect a whole scene for hierarchy and native-scale regions for alignment, overflow, and state cues. Exercise realistic content, tight widths, supported themes, and other views that share the changed component.
2. **Complete the task.** Start from the normal entry point. Exercise keyboard navigation and the platform’s primary pointer or touch input. Trigger the operation on an eligible target, check its actual effect, return to the originating context, and verify that focus, selection, and feedback make sense. Exercise an unavailable target, interrupted operation, or recoverable error where applicable.
3. **Verify the meaning.** Use a known target, input, and outcome. Watch live data through several real updates. Verify that labels, scope, numbers, actions, and completion messages describe what actually happened. A still image can show an outline, but only a real transition reveals whether the command runs twice or yesterday's target receives today's result.
4. **Close the correction.** Compare the result with the user's specific feedback and the original evidence. Check that a previously rejected implementation would fail the new check. Repair failures and repeat the affected checks, including uses of the same component elsewhere. Identify any state that could not be exercised.
