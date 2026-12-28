# Storybook

Treat these Storybook rules and the shared lint policy as hard requirements for Storybook files, including review-only tasks. Follow existing repository Storybook conventions unless they conflict with an explicit lint or policy contract.

## Layer Selection and Coverage

- **Test layer:** Put pure logic and isolated hooks in unit tests; put component rendering, focus, keyboard, async UI state, and modal behavior in Storybook stories with `play` tests; put multi-page navigation, persistence, and full network stacks in E2E tests.
- In story-first repositories, treat Storybook as the canonical component-behavior artifact instead of splitting the same behavior across ad-hoc stories and duplicate component tests.
- Create one story per meaningful user-visible state or configuration (initial/empty, populated, loading, success, error, disabled, submitting, destructive confirm/cancel, keyboard/focus, a11y semantics); reuse an existing story when it already covers that state.
- Put cross-story providers (theme, router, query client, global CSS, shared network interception) in shared preview decorators. Keep single-story harness state local, initialize directly or via lazy `useState(() => ...)` (no mount-only `useEffect` resets), and render harness state/callback effects visibly so `play` assertions can observe them.
- Extract repeated setup, provider wiring, or interaction sequences into group-local `helpers.ts[x]`, keeping story-specific assertions inside each story's `play` function.

## Policy-Driven Story File Contract

- Place every `*.stories.tsx` under a `stories/` tree in the same canonical component area (`components/`, `templates/`, or `layouts/`) and nearest package as its resolved owner, not as loose siblings beside runtime files. Functional catalog groups do not need to mirror runtime folders; feature-local story trees inside that area also qualify.
- Place Storybook project-support TSX files under `.storybook/*.tsx` or `.storybook/**/*.tsx`; they are harness files, not component ownership files.
- Preserve the resolved source-file basename: `ComponentName.tsx` → `ComponentName.stories.tsx` (or `component-name.tsx` → `component-name.stories.tsx` with `FilenameStyle.DashCase`). Compound parts (e.g., `Panel.Header` from `Panel.tsx`) belong in `Panel.stories.tsx`.
- Keep the owning component under `components/`, `templates/`, or `layouts/`.
- Bind the default export as a top-level typed `const` annotation—never `as Meta<...>` or `satisfies Meta<...>`:

  ```tsx
  // src/components/stories/forms/ComponentName.stories.tsx
  import type { Meta } from "@storybook/react";
  import { ComponentName } from "../../fields/ComponentName";

  const meta: Meta<typeof ComponentName> = {
    component: ComponentName,
    title: "@scope/package/components/forms/ComponentName",
  };

  export default meta;
  ```

- `Meta<typeof Component>` and the effective `component` property must resolve to the same source file and symbol. Imports, aliases, and re-exports establish ownership; titles, group names, and matching filenames do not. Two different exports from one file are distinct bindings, and one same-named component cannot cover another. Never use story, test, hook, or fixture modules as component owners or cross a package or canonical component-area boundary.
- Metadata resolves in property order: local `const` spreads can supply `component`, a later explicit property wins, and an unknown later spread invalidates it. Keep metadata and compound objects statically resolvable: visible mutations, mutating calls, untracked escapes, and accessor-bearing objects invalidate ownership (including aliases). A later explicit `component` overrides an unknown spread but does not repair mutation of the resulting metadata.
- For wrapped compound components, use native `Object.assign` with a fresh named function expression and stable data-object sources (e.g., `Object.assign(function Panel() { ... }, { Header })`). Source aliases, spreads, and later-source precedence remain resolvable; unknown target factories, getters, and prototype-changing keys do not establish part ownership.
- Derive `meta.title` from the package-relative story path with structural `src/` and `stories/` segments removed, preserving functional catalog group segments (describes catalog location only, not ownership).
- Limit story-file exports to the approved Storybook surface. Reserve each catalog group inside `stories/` for `*.stories.tsx`, group-local `helpers.ts[x]`, `fixtures.ts[x]`, and `fixtures/` descendants (no runtime modules, tests, or arbitrary support files). Follow [Fixture Rules](testing.md#fixture-rules): no inline `fixture_...` / `factory_...` bindings in stories, import via the area's canonical `./fixtures` entrypoint, and never reach into private fixture files.
- Give every exported story a typed `Story` binding and a `play` function unless `meta.tags` or `story.tags` exclude Storybook's built-in `test` tag with `"!test"`. (For purely presentational components, keep `play` simple and assert rendered output directly.)
- Export shape:
  - Single exported story: `const Default: Story = { ... }; export { Default as ComponentName };`
  - Multiple exported stories: `export const StoryName: Story = { ... };`

## Browser `play` Tests

- Treat `play` tests as real browser tests (Playwright via `@alexgorbatchev/storybook-test-runner-bun` against `storybook-react-rsbuild`), not JSDOM or Vitest browser mode. Use `storybook/test` utilities (`within`, `userEvent`, `expect`, `waitFor`). Never use JSDOM hacks, manual DOM event mocking, `dispatchEvent` simulations, or geometry stubs (`getBoundingClientRect`, `elementsFromPoint`); assert real DOM and computed browser state.
- For interactive components, do not stop at `toBeVisible()`—drive the interaction and assert observable results (updated text, pressed/disabled state, callback effects, opened/closed overlays, layout constraints).
- Do not write tests that only assert static CSS, Tailwind class strings, theme token values, exact color values, xterm palettes, or full stylesheet text when those are implementation details; prefer observable behavior, accessibility state, config registration, or browser-visible interactions.
- Never use hard-coded timeouts (`setTimeout`, `sleep`, arbitrary delays). Wait on observable browser transitions using `findBy*` (appearance) and `waitFor` (disappearance or state settling).
- Expose accessible names on interactive controls, give modals dialog semantics (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, optional `aria-describedby`), and scope assertions with `within(dialog)` instead of brittle index selectors (`getAllByRole(...)[1]`).

## Warnings and Debugging

- Treat React `act(...)` warnings, console warnings, and unhandled errors as failures—even when they appear only in Storybook unless proven a framework bug. Never suppress `act(...)` warnings, mute `console.error` globally, or leave a flaky story green.
- **Focused input teardown on Enter/Escape (`act(...)` warnings):** Do not unmount an active input directly inside `onKeyDown`/`onKeyUp`. Record commit/cancel intent in a ref (e.g., `shouldCommitRef.current = true`), call `event.currentTarget.blur()`, and perform the commit/cancel and unmount inside `onBlur`.
- **Intentional error-boundary stories:** Keep temporary error-log interception narrowly scoped to that story, install it **before** the crashing child renders (effect-time interception is too late for render-time crashes), and restore the original logger on unmount.
- **Harness-only state churn:** Remove mount-only `useEffect` resets that duplicate `useState(...)`; initialize once with `useState(createInitialValue)`.
