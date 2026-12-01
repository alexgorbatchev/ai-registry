# TypeScript Testing

Mandatory testing rules for TypeScript projects (using Bun's test runner by default; use the project's configured runner otherwise).

## Test Organization

- Reuse existing fixtures and helpers in the adjacent `__tests__/` directory before creating new ones.
- Colocate `__tests__/` directly beside the source directory it tests (e.g., `blocks/__tests__/BlockBuilder.test.ts`, not a top-level `src/__tests__/`).
- Name test files `{sourceFileName}.test.ts` or `{sourceFileName}.test.tsx`. Hook tests must preserve the source basename and extension (`hooks/useAccount.ts` → `hooks/__tests__/useAccount.test.ts`; `hooks/useAccount.tsx` → `hooks/__tests__/useAccount.test.tsx`).
- Reserve `__tests__/` strictly for `*.test.ts[x]`, `helpers.ts[x]`, `fixtures.ts[x]`, and `fixtures/`.

## Rules

- **No conditional logic in tests:** Never use `if`, `else`, `switch`, or ternaries—they can skip assertions and create false positives. Use `assert(...)` from `node:assert` for type narrowing without branching.
- **Exact string matching:** Never use partial string matches (`toContain`, `toMatch`). Assert complete output with `toBe(...)` or `toMatchInlineSnapshot(...)` (preferred for multiline or complex strings).
- **No manual throws:** Never use `throw new Error(...)` as an ad-hoc failure path in committed tests; use matchers, `assert(...)`, or `assert.fail(...)`.
- **No module mocking:** Never mock whole modules. Inject collaborators and stub the injected dependency.
- **Keep tests runnable and intact:** Never delete or skip tests to make a suite pass; keep committed tests runnable by default.
- **No low-signal tests:** Do not write tests for testing helpers, or tests that only verify static constants, raw configs, hardcoded values, static CSS/Tailwind class strings, theme token values, exact color values, xterm palettes, or full stylesheet text when those are implementation details (verifying a constant returned by dynamic logic is fine).
- **Preserve failure visibility:** Do not filter CLI test output in a way that hides failures or masks exit status.
- **Isolation:** Do not export from test files, and do not import anything from `__tests__/` into runtime (non-test) modules.

## Fixture Rules

- Use one local fixture entrypoint per test or story area: `fixtures.ts`, `fixtures.tsx`, or `fixtures/index.ts`.
- Declare shared fixtures and factories in `fixtures.ts[x]` under `__tests__/` or `stories/` as direct `export const fixture_<lowerCamelCase>` or `export function factory_<lowerCamelCase>` bindings with explicit concrete types imported from outside the declaration file. Do not declare local interfaces, type aliases, or enums there.
- For the directory form, keep `fixtures/index.ts` a pure re-export barrel over checked `fixtures.ts[x]` declaration files inside that same fixture directory (including nested owners), using unaliased named exports (`export { fixture_account, factory_account } from './fixtures'`) or bare wildcard exports (`export * from './fixtures'`) while preserving binding names.
- Extensionless relative re-export sources require an existing matching `.ts` or `.tsx` declaration file; do not point them at extensionless files or directory-only barrels, and do not end source paths with `/`.
- Keep local declarations, default exports, namespace exports, type-only exports, and `index.tsx` out of fixture barrels. Do not re-export fixtures through helpers, runtime modules, another fixture area, or arbitrary support files; wildcard syntax does not bypass these ownership rules.
- Do not declare `fixture_...` or `factory_...` bindings inline inside consumer tests or stories.
- Import fixtures using unaliased named imports from the same area's canonical relative `fixtures` entrypoint; do not import private declaration files directly.
- Lint boundary caveat: the shared lint policy checks direct relative re-export edges and fixture-like exported names, not arbitrary package aliases, symlinks, or transitive module graphs—inspect those boundaries explicitly rather than treating a clean lint result as proof of fixture isolation.

## Running Tests

For Bun projects, use the recipes from [Bun justfile](../bun/justfile.md) (or the project's configured equivalents):

- Single file: `bun test [file]`
- Update snapshots: `bun test --update-snapshots`
- Full test suite: `just test`; apply lint/format fixes: `just fix`

Select minimal affected checks and report measured durations under [testing and coverage](../testing-and-coverage.md).
