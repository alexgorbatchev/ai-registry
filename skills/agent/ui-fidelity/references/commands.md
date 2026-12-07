# Commands, forms, and feedback

## Give each command an object and a scope

Use the verb people would use for the operation and name its object when the surrounding context leaves room for doubt. **Copy Path** should copy the complete path even when the row displays a shortened version. **Copy Name** should copy the name alone. In an AI activity stream, show which skill loaded or which tool ran, with its outcome visible in the collapsed row. Two successive rows labeled only “Skill” make distinct operations indistinguishable. Identify the speaker and render user and agent Markdown with its lists, links, and code blocks intact.

Derive availability from the current target, its state, and the command’s prerequisites. A row can have keyboard focus, belong to the selection, and already be managed by the application. Give the durable state its domain name, such as “Managed.” Reserve the selection treatment for the current selection. An ordinary command may be available continuously without ever looking pressed. When its eligibility would be surprising, identify the qualifying object or count beside the control or in its picker.

Carry the same availability and targeting rules through the button, menu, and shortcut. Exercise a target with no eligible objects, one eligible object, a change of active account or scope, and the moment after success. If eligibility changes with a confirmation open, recheck the identified object before applying the command. A new object at the same row index or with a reused short identifier must never receive its predecessor’s action.

For bulk commands, make the scope legible before execution. Right-click inside a multiselection and then on a row outside it. Match the platform’s selection convention, update visible selection or menu wording to identify the actual targets, and verify which objects changed. If a group command includes collapsed descendants, include them in the count.

Show progress on each affected row and update it as that item completes. Keep a failure indicator on the failed row after the batch finishes. Make its reason inspectable by pointer, keyboard, and touch where supported. For a collapsed group, surface the failure on the parent and reveal the affected member on expansion. Exercise a batch with one success and one failure, reorder the list, inspect the failed item’s reason, and verify the available recovery acts on that item alone.

## Choose fields by the values they accept

Use an autocomplete combobox for an input with a list of known options. Show available choices when the user opens it, filter as they type, and preserve the current selection when they open and dismiss the list. Give the field a persistent label and use its platform combobox semantics so assistive technology can identify the field, expanded state, and active option. Arrow keys browse, Enter chooses, and Escape dismisses the list. When the list is open, Enter on a suggestion must not also submit the form.

Decide whether unknown input is legal from the operation itself. A field that links to an existing record must resolve to that record. An unmatched value should produce an inline explanation. For a field that can create a value, offer an explicit choice such as **Create “Design”** beside the filtered matches. Keep enough identifying context to distinguish two matches with the same display name. [Inspect an existing match and an explicit create choice](../assets/autocomplete-create.png) When suggestions arrive asynchronously, keep later keystrokes intact and discard obsolete results. Display loading, no matches, and lookup failure as distinguishable states.

Show existing structured settings inline as labeled values where users inspect or edit them. For specialized expressions, provide a guided editor for common cases and raw entry for the full supported syntax. Open a valid expression that the guided editor cannot represent, switch modes, save, and reopen it. Preserve its meaning exactly. Indicate when an expression requires raw mode before a guided edit would discard part of it.

Put a field error beside the value the user can correct and associate the message with that input. Keep all other valid entries, the current subject, and the user’s draft on a rejected save. Move focus to the first actionable problem when submitting a form with errors. An unsuccessful lookup or disconnected service needs a recovery action in place. Test correction and resubmission without re-entering the form. Make it clear when settings take effect. Apply each change with observable feedback, or keep edits in a draft until Save. Cancel and reopening should show the values that contract promises.

## Menus, keyboard, and confirmations

Put frequent actions at the first menu level. For a small set of copyable values, expose named commands there and keep long values selectable in the inspector. A tooltip can explain a value, but it cannot serve as its only copy surface. Anchor a submenu at the **outer edge of the parent menu**, aligned with the invoking row. Open it against both sides of the window and near the bottom. Flip or clamp its position so the borders and menu items remain usable. Try keyboard navigation as well as the pointer crossing into it. [Compare submenu anchors](../assets/submenu-outer-edge.png)

When menu choices have technical codes, put the plain-language action names on the left and right-align the codes in a common column. Explain each choice’s effect on hover and keyboard focus, or inline where touch is the primary input. Omit decorative parentheses around the codes. Reserve a trailing ellipsis for commands that require further input before execution.

Show shortcuts alongside their commands with the platform’s modifier names. Draw a simultaneous chord as one combination and a sequence as successive presses so users can tell which keys to release. Exercise the shortcut with the intended view focused. In nested overlays, Escape dismisses the innermost open surface first. Restore focus to its invoker or to a sensible surviving control if that item was removed.

Follow the product’s consequence and recovery conventions when deciding which actions need confirmation and which action Enter invokes. When confirmation is warranted, put the actual target name and scope in prominent text, include the count for a batch, and state what will happen in the action label. Emphasis must remain visible in each supported theme. [Compare confirmation scope and target emphasis](../assets/scoped-confirmation.png) Keep focus inside a modal while it is open. Test opening by keyboard, initial focus, Tab and Shift+Tab, Enter, Escape, and focus after closing. Verify that dismissal leaves the target untouched. Use a compact dialog or local notice for a short message so the originating work remains recognizable.

## Show work as it happens

Acknowledge an accepted action where it started. Show what is pending, prevent duplicate submission while it runs, and keep unrelated controls usable. When duration is unknown, name the work in progress. Show a percentage only when the denominator is meaningful. Keep the pending and completion treatment from shifting a row or button under the pointer. Expose meaningful progress and completion to assistive technology without announcing every streamed line or sample.

Stream usable results as they arrive. For a large hierarchy, show immediate siblings early, make them navigable, roll up descendants into their parents, and expand detail on demand. Keep partial totals visibly provisional. Test one slow, deep branch alongside several small siblings. Users should be able to explore those siblings while the expensive branch is still running. On cancellation, distinguish interrupted from complete and retain useful results. [Compare partial and interrupted folder results](../assets/progressive-results.png) Keep late updates attached to their originating target when the user navigates away.

For a view of a recorded scan, Back or Up restores the parent’s prior results, selection, scroll position, and completeness immediately. **Refresh** deliberately starts new work. To distinguish these behaviors, drill down, change the underlying data, return, and then refresh. Verify that returning shows the previous result and that refreshing discovers the change. For a live view, preserve the navigation context while it receives external changes.

When the task produces logs or a conversation, append readable entries while it runs. Keep a reader who has scrolled back at their place and provide a way to resume following new output. Let the task emit a distinct final line immediately before exit. Verify that the line remains present alongside the correct completion state when the view is revisited.

## Show the outcome where it matters

Verify the user-visible effect before reporting success. A management view should offer every supported transition from the state where it applies. If same-version repair is supported, it belongs beside the installed item. Starting a repair returns that item to the same “Installed” state, so the unchanged label cannot tell the user the repair worked. Confirm the result explicitly beside the action. If success promises a working service, check that it responds. Trigger the action and inspect the feedback in the same open view where the user triggered it. [Inspect the outcome when both states say Installed](../assets/scoped-repair-outcome.png)

For failure, identify the target, the consequence, and an available next action. If an optional capability is missing but a fallback is working, name the active method neutrally and offer the optional setup directly where available. Give warning emphasis to actual loss or risk. A user must be able to discover and perform the remedy with a keyboard or touch wherever those inputs are supported.

If an item has an allow/deny state, place its permission icon beside the item’s title. Give the two states distinct shapes, accessible names, and tooltips saying what is allowed or denied. Expose that explanation on hover and keyboard focus and provide a touch equivalent where needed. Apply the same accessible labeling to other compact status icons.

Where identity affects the interpretation of a row, use recognizable provider or agent marks. Mark a fork beside its name when distinguishing it from the original matters. Show an associated subscription tier as a colored badge with the plan name legible in each supported theme. Keep the badge and reset timestamp visually subordinate to the provider name.
