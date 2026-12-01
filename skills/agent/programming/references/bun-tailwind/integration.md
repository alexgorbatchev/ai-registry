# Tailwind v4 and Bun integration

Keep Tailwind v4 CSS-first with shared semantic tokens in an exported stylesheet. Apply Bun-specific plugin wiring only in Bun projects.

## Bun plugin registration

Bun has two independent Tailwind plugin paths—when a repo uses both, wire both intentionally (`bunfig.toml` does not apply to manual `Bun.build()` calls):

- **`Bun.serve()` static/HTML routes:** register `bun-plugin-tailwind` in `bunfig.toml`:

  ```toml
  [serve.static]
  plugins = ["bun-plugin-tailwind"]
  ```

- **Manual `Bun.build()` scripts:** import `bun-plugin-tailwind` and pass `plugins: [tailwindPlugin]`.

## Stylesheet, theme tokens, and scanning

- **CSS-first config:** Start the entry stylesheet with `@import "tailwindcss";` and express tokens and scan roots with `@theme` and `@source`. Do not introduce `tailwind.config.*` unless forced by a legacy requirement CSS directives cannot satisfy; state the reason explicitly if you deviate.
- **Shared theme tokens:** Define reusable semantic tokens in a standalone exported stylesheet (e.g., `src/theme.css`) using `@theme inline` mapped to `:root` CSS custom properties rather than hard-coding values in components. Import it from app/demo entry CSS and consumer examples.
- **Explicit `@source` scanning:** Add `@source` directives for component sources, demos, or published package output directories outside the local entrypoint tree. Update `@source` lines whenever those paths move.
- **Published libraries:** Export the theme stylesheet and document consumer wiring in README/install docs—without `@source` pointing at the built package in `node_modules`, consumers import successfully but ship missing utility classes:

  ```css
  @import "tailwindcss";
  @import "<package>/theme.css";
  @source "../node_modules/<package>/dist";
  ```

  Keep these docs aligned whenever package output layout changes.
- **Component styling:** Author components with utility classes in JSX/TSX; compose conditional or colliding classes through a `cn(...inputs)` helper built on `clsx` + `tailwind-merge`. Reserve raw CSS for tokens, resets, and cases where utilities do not fit.

## Validation and reporting

After Tailwind changes:

1. Run the project's dev or build command, confirm Bun emits a CSS asset for Bun-built frontend bundles, and verify component and demo utility classes appear in the built CSS.
2. For consumable libraries, confirm README/install docs still match the exported theme path and `@source` output directory.

In your report, state:

- which bundling path changed (`bunfig.toml`, manual `Bun.build()`, or both)
- which stylesheet owns the Tailwind `@import` and `@source` directives
- where theme tokens live
- how consumers must wire the package (for libraries), and the reason for any deviation from this pattern
