# TypeScript

## Prohibited Patterns

- `any` and `as any`
- Type assertions (`as Type`), except branded types, DOM elements, and test mocks
- Inline imports or `require()` statements
- Inline type imports such as `import("vite").PluginOption`
- Inline structural type expressions when inference or a named type can carry the contract
- Unjustified dynamic imports (`await import()`) outside lazy-loading, optional dependency, or plugin boundaries
- Namespace imports or exports (`import * as Foo`, `export * as Foo`)
- Unnecessary renaming imports (`import { Foo as Bar }`) without a name conflict or clarity benefit

## File Naming and Ownership

Name each file to match the exact name and casing of its single primary export (`createUser.ts`, `UserProfile.ts`, `IUserService.ts`, `Config.ts`). When multiple related items are exported, name the file after the primary one.

Special files:

- `constants.ts`: value-only constants
- `types.ts`: type-only definitions (no runtime implementations)
- `index.ts`: public API re-exports only
- Utility collections: `stringUtils.ts`, `dateUtils.ts`
- Tests: `{sourceFileName}.test.ts[x]` in an adjacent `__tests__/` directory

Ownership-location rules:

- Component ownership `.tsx` files live under `components/`, `templates/`, or `layouts/`, named `ComponentName.tsx` by default or `component-name.tsx` when the shared config uses `FilenameStyle.DashCase`.
- Nested feature directories and canonical `stories/`, `__tests__/`, and `hooks/` subtrees are allowed inside component areas; keep each role to its strict file rules rather than adding arbitrary runtime or support modules.
- Exported runtime hooks whose names start with `use` live in direct-child `hooks/useThing.ts[x]` files (or `hooks/use-thing.ts[x]` with `FilenameStyle.DashCase`).
- Hook-owned `.tsx` files follow hook contracts and matching test requirements rather than component naming, test-id, or component-story requirements; shared raw-JSX and direct-styling ownership boundaries still apply.
- Organize `stories/` into functional catalog groups independently of runtime folders; reserve each group for `*.stories.tsx`, group-local `helpers.ts[x]`, `fixtures.ts[x]`, and `fixtures/` descendants, subject to [Fixture Rules](testing.md#fixture-rules).
- Establish story ownership through the exact typed meta and effective component binding in the same package and canonical component area, preserving the source-file basename; follow the [Storybook file contract](storybook.md#policy-driven-story-file-contract).
- Reserve `__tests__/` for `*.test.ts[x]`, `helpers.ts[x]`, `fixtures.ts[x]`, and `fixtures/`.

## Naming and Type Safety

- Prefix interfaces with `I` (`IUserService`), constants in `SCREAMING_SNAKE_CASE`, and CSS classes in `kebab-case`.
- Prefix booleans with `is`, `has`, `can`, `should`, `will`, or `does`.
- Name caught error variables `error`, never `err` or `e`.
- Keep path variable naming full and consistent within scope (`sourcePath`/`destinationPath`, not `dest`).
- Declare explicit return types on exported/public functions; local callbacks and obvious local helpers may rely on inference.
- Declare explicit types on variables not initialized from function calls when needed; prefer existing named types and type guards over inline structural types or `as` assertions.

## Module Structure

- Re-export public APIs through `index.ts` at package/module boundaries using explicit named exports; wildcard exports are acceptable only in small internal modules with low collision risk, and private folders do not need barrels.
- For test and story `fixtures/index.ts` barrels, follow [Fixture Rules](testing.md#fixture-rules).
- Keep `index.ts` a pure barrel (no local runtime logic), `constants.ts` value-only, and `types.ts` type-only (never leak values from `types.ts`).
- Import declared types from their owning type modules, never from `constants.ts`, with one exception: allow named erased imports from `constants.ts` (`import type { VALUE }` or `import { type VALUE }`) only when the binding has at least one use and every resolved reference is the value root of a `typeof` query (e.g., `export type UserStatus = (typeof USER_STATUSES)[number]`). Aliases and qualified property queries follow the imported binding; a shadowed local does not qualify an unused import.
- Keep actual type references, local type re-exports of imported bindings, unused type imports, default or namespace type imports, and inline `import()` type expressions outside that `constants.ts` exception. Run `bun check --no-script` to confirm the queried export is a value, because the lint rule checks local binding use rather than cross-module types.

## Architecture

- Keep core logic in pure functions and isolate side effects (filesystem, network, logging, env reads) at application edges and entry points.
- Avoid singletons: inject collaborators (`FileSystem`, HTTP client, logger, config) explicitly as arguments for testability.
- Build configuration objects via pure functions that take raw inputs (e.g., env object), parse and validate them with a validation library into a typed config at the entry point, and pass the result via dependency injection.

## Tooling

- Typecheck with `bun check --no-script` in Bun projects and `tsc --noEmit` elsewhere. `bun check` emits nothing, so a build that emits JavaScript or declarations keeps `tsc`.
- **Shared lint and format policy:** `@alexgorbatchev/typescript-ai-policy` needs Bun 1.5.0 or newer and runs with `bun lint --no-script` and `bun fmt --no-script`. It does not install `oxlint` or `oxfmt`, and `oxlint.config.ts` and `oxfmt.config.ts` keep their names.
- **TypeScript 7 side-by-side:** TypeScript 7 ships as a native binary without a programmatic compiler API. When a build emits or an editor needs the native `tsc` while tooling dependencies (`tsdown`, `@typescript-eslint/rule-tester`, `rolldown-plugin-dts`, etc.) require `require("typescript")`, keep `typescript` at `6.x` (`>=6.0.3`) in `package.json` and install TypeScript 7 under the `@typescript/native` alias:
  ```bash
  bun add -d @typescript/native@npm:typescript@^7.0.2
  ```
  This exposes the native `tsc` binary and LSP at `node_modules/@typescript/native/bin/tsc` while preserving programmatic `typescript` API compatibility.
- **TypeScript 7 LSP (`tsc --lsp --stdio`):** Send `sendNotification("initialized", {})` with an explicit empty `{}` params object after `initialize`, as some server implementations require it to proceed.

## Formatting

- 120-character line length; no file header comments.
- Place imports at the top of the file before any other code; use the shortest import path for `@scope/pkg` packages.
- Indent multiline template literals to match surrounding code.

## Related References

- [TypeScript testing](testing.md)
- [React development and testing](react-development.md)
- [Storybook](storybook.md)
