# GPUI layout and interaction

## Choose Ely components before building the view

Build GPUI controls with Ely UI Kit. Start from the component that owns the interaction, such as a button, picker, menu, or split pane, and apply the product’s theme through the kit. Check the API in the project’s resolved Ely revision. The umbrella Cargo package is `ely-gpui-component` and its Rust module is `ely_gpui_component`. For a resizable sidebar, check the rendered behavior of the layout primitive. Ely’s `Sidebar` supports collapse to a rail. Use a draggable split such as `layout::SplitPane` for continuous resizing, and connect it to the saved preference and keyboard adjustment. [Ely UI Kit upstream](https://github.com/ELY-Open-Source/Ely-GPUI-Components)

For a hierarchical collection, start with Ely’s tree control (`lists::Tree`, or `tables::TreeTable` for tabular data). Extend the existing component when its supported interactions need additional behavior. Exercise selection, recursive disclosure, drill-down, and keyboard focus through the rendered tree after the extension.

### Display AI agent work

Use Ely’s `agent` components for structured work and its `chat` components for conversation, including when the activity is embedded in a task inspector. Choose the component from the event the runtime emitted.

| What happened | What to render |
| --- | --- |
| A user or agent sent a message | Use `chat::MessageBubble` for the speaker and `chat::StreamingMarkdown` for streamed prose. Preserve lists, links, and code blocks while text arrives and after the transcript reopens. |
| A tool ran or a skill loaded | Use `agent::ToolCallCard` with the actual tool or skill name and outcome. For a generic skill-loading tool, show the requested skill’s name in the visible summary. Keep available arguments, results, and errors inspectable. |
| The agent published a plan or file change | Use `agent::AgentPlan` for steps and their states, and `agent::FileChangeCard` for the affected file and change. Bind each to the event it describes. |
| Work is waiting for permission | Use `agent::ToolApprovalDialog` for the requested action and wire its choices to the pending request. Show the runtime’s resulting state after the user decides. |

Exercise a run with two different skills and a streamed response. The two skill names should be distinguishable with details collapsed. Follow one call through completion, reopen the activity, and check that its result, speaker identities, formatted messages, and final streamed text survive.

## Align the painted glyph with the first text line

For a leading icon, checkbox or disclosure control beside wrapping text, top-align the two columns. Give the leading visual a fixed-width slot the height of the title’s first line. Center its glyph inside that slot. Derive both heights from the same typography token. A taller pointer target can surround the visual independently.

```rust
let leading = div()
    .flex_none()
    .w(icon_column_width)
    .h(title_line_height)
    .flex()
    .items_center()
    .justify_center()
    .child(icon);

div().flex().flex_row().items_start().gap(gap)
    .child(leading)
    .child(div().flex_1().min_w_0().line_height(title_line_height).child(title))
```

Render a single-line title, a wrapped title and a title with a subtitle at the same width. The glyph should stay at the same vertical offset from the title’s first line in all three. Inspect the painted shape as well as its bounds. Asymmetric whitespace inside an SVG can make a centered box look misaligned.

## Check painting at the actual window scale

Use the same font and line-height values to measure and paint the label. A centered layout rectangle can contain text painted too low. Apply line height to the text subtree; look at a label containing letters with ascenders and descenders in the running window. Open a dialog and a detached tooltip. If the overlay loses the application font, set the font on its root and check the final render in each supported theme. [Compare the detached tooltip with its table](../assets/detached-tooltip-type.png)

Snap canvas hairlines to physical pixels using the window scale. Derive header, body, and custom-painted separators from the same column geometry. At 1× and high DPI, add enough rows to make the scrollbar appear. Scroll to a section break and inspect both ends of each divider. If the discrepancy appears only with a scrollbar, check the content gutter before adjusting individual header offsets.

## Check event delivery and focus

Give repeated and stateful controls stable identities tied to the underlying objects. If a live list reorders, a focus handle, open menu, or pending operation must remain attached to its original object. Reorder two identically named rows while a menu is open, invoke a command, and verify its target.

Exercise hit testing where controls overlap. Put the pointer over an embedded row control, then scroll the list. An overlay with `occlude()` blocks wheel input to content behind it. Limit its hitbox to the region that should intercept input. Check that the icon activates its own command once and consumes the event when activating the parent row as well would change the result. Repeat after scrolling the control near a clipped edge.

When a popup closes, restore focus to its invoking control or a sensible surviving view. Open it from the keyboard, dismiss it, then use a navigation key to verify where focus actually landed. For a finder over a pane, the first Escape belongs to the finder. Test the normal shortcut again after dismissal so a stale focus handle cannot strand the keyboard.

## Deliver asynchronous results safely

Keep slow I/O and expensive computation off the UI thread. Deliver each partial result back through the appropriate view or model update, then notify the affected view so the result is visible while other work continues. Associate each update with the object and request that started it. A weak view reference can protect the window lifetime; it cannot tell whether the user switched to another object in the same surviving view.

Start a slow load for one object, switch to another, let the first complete, then close the window with a request still pending. Verify responsiveness, correct attribution of the displayed data, and safe completion after the view disappears. Reopen through the ordinary entry point and inspect the state the user actually sees.
