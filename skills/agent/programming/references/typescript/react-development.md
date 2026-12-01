# React Development and Testing

For general TypeScript file naming, exports, and ownership-location rules (including `hooks/`, `stories/`, and `__tests__/`), follow [TypeScript conventions](conventions.md).

## Test ID Contract

Apply these rules unless the repository documents a different contract. Prefer accessible queries in tests; add `data-testid` only when an element is not reliably targetable via role, label, text, or semantic structure.

- Put the plain component name on the component's root element (`data-testid="PlanChat"`). Never invent `--root` or other root suffixes unless explicitly required.
- Name tagged child elements `ComponentName--thing` with kebab-case semantic targets (`data-testid="PlanChat--thread-viewport"`), never positional names or unscoped IDs (`thread-viewport`).
- Local helper components that render their own tagged root use their own name (`testId="ReasoningPart"`), never the parent's prefix (`PlanChat--reasoning-card`).

## JSX Over `createElement`

Do not use `createElement` or `React.createElement` in ordinary application code (component bodies, conditionals, lists, wrappers, providers, or registries expressible in JSX). Allow it only for genuine domain constraints (schema/AST/MDX renderers, dynamic plugin component types, raw framework integration points), and isolate, document why JSX is insufficient at the use site or adjacent docs, and test it.

## Component Design and Styling

- Expose supported visual choices through typed component-owned props (`variant`, `size`, `tone`, `density`, `layout`, or explicit state props). Never expose `className` or `style` from app or feature components as public styling escape hatches.
- Reserve direct `style={...}` strictly for dynamic geometry that cannot be represented statically; never use inline styles for static colors, spacing, typography, or state styling.
- Consumers rendering an imported styled product component must not pass `className` or `style` to change spacing, size, color, typography, layout, or state styling—add or extend a named variant on the owning component instead.
- Use `startEnhancer` and `endEnhancer` for optional leading and trailing visual slots around main content (not `leftIcon`, `rightElement`, `prefix`, `suffix`, or `actionSlot`) unless the surrounding codebase already standardizes otherwise. Keep enhancers presentation-oriented; expose primary actions as named command props (e.g., `onRemove`) or separate action components.
- Treat UI consistency as continuous while editing: eliminate repeated inline styles, consumer-side class names, wrapper markup, and duplicated visual constants by reusing or extending shared primitives and variants, keeping layout, colors, spacing, sizing, typography, density, borders, and interaction states aligned with nearby views.

### Native Primitive Styling Ownership

When the repository uses the shared TypeScript policy, style a Base UI native primitive only inside a runtime component ownership file under `components/`, `templates/`, or `layouts/`. Story, test, hook, fixture, and other support files do not gain this allowance; raw DOM styling allowances remain separate.

- Verify the installed `@base-ui/react` version is **1.9.0** and the import names an exact reviewed public primitive or part. Do not assume every package export qualifies or infer ownership from a familiar JSX name; unsupported versions and symbols require shared-policy work, not consumer allowlists or lint suppressions.
- Preserve import provenance and lexical scope: named and renamed imports qualify when they resolve to a reviewed export; default imports, type-only imports, local wrapper aliases, shadowed bindings, and product component re-exports do not. Policy recognition of namespace imports does not relax TypeScript conventions against introducing them.
- Use Base UI's [`className` and `style` APIs](https://base-ui.com/react/handbook/styling) (including state callbacks), keeping static presentation in classes and reserving `style` for dynamic geometry.
- When explicit styling accompanies a [`render` prop](https://base-ui.com/react/handbook/composition), every visible render link must terminate in an intrinsic element or another verified native primitive (JSX and resolvable const element aliases qualify; unknown callbacks, props-supplied targets, and unknown later spreads do not). Do not style a product component through a native wrapper; composition without explicit styling remains allowed.
- If package identity, symbol provenance, or the render terminal cannot be verified, keep the styling restriction and resolve the missing contract instead of renaming imports, relocating product code into support roles, or adding evasive wrappers.

## Code Organization

- Organize code by feature or domain folders. Keep component ownership `.tsx` files under `components/`, `templates/`, or `layouts/`, and keep raw intrinsic JSX and direct styling props inside component ownership files when separated from consumer TSX.
- Never dump unrelated modules into a broad `lib/` directory; keep `lib/` for shared infrastructure and place feature-specific code in named subfolders (e.g., `lib/githubExtraction/`, `lib/youtubeExtraction/`).

## React Testing

Follow [TypeScript testing](testing.md) for test organization, prohibitions, and fixtures, plus these React-specific rules:

- **Test layer selection:** Put pure transforms, parsers, selectors, reducers, helpers, and isolated hooks in unit/integration tests; put component rendering, focus, keyboard, async UI state, and modal behavior in [Storybook](storybook.md) `play` browser tests.
- **Deterministic test harnesses:** Initialize React state directly or via lazy `useState(() => ...)`; avoid mount-only `useEffect` resets that restate initial state, and keep mocked callbacks and dependencies explicit.
- **Zero-suppression warning policy:** Treat React `act(...)` warnings, console warnings, and unhandled errors as failures—fix timing, state-update scheduling, or test wiring instead of suppressing them. If pressing Enter or Escape unmounts a focused input and triggers `act(...)` warnings, record commit/cancel intent in `onKeyDown`, call `blur()`, and let `onBlur` own the unmount (see [Storybook debugging](storybook.md#warnings-and-debugging)).
- **Modal assertions:** Give confirmation dialogs `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, and optional `aria-describedby`, then query within the dialog landmark instead of relying on button order.
- **Observable assertions only:** Never write tests that only assert static CSS, Tailwind class strings, theme token values, exact color values, or full stylesheet text when those are implementation details; assert observable behavior, accessibility state, config registration, or browser-visible interactions.
