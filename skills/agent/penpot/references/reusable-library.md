# Reusable library structure

Penpot-specific sharing, token, component, and versioning rules for libraries consumed by other files.

## Sharing mechanics

- Unpublishing a library disconnects every consumer; already-placed assets remain but lose their link.
- Components, colors, and typographies propagate through the consumer's Updates panel until accepted.
- Tokens propagate **only** when the consumer selects the library via "Set as tokens source" (a file has one tokens source: itself or one library). Consumers can apply tokens and switch themes but cannot edit, rename, or delete them. Token updates reach consumers immediately without the Updates panel; renaming or deleting a token leaves applied layers stale with a missing-token marker unless remapped.
- Token import is unavailable in any file whose tokens source is a library; always import into the library file itself.

## Source of truth

- Never mirror token values as library colors or typographies — mode-specific copies contradict themes. Create library colors only for values without a token and note why in their description.
- Generate tokens from codebase theme definitions rather than editing by hand. Penpot uses W3C DTCG (`$value`, `$type`, `$description`); multi-file import maps each JSON file to a token set plus `$themes.json` and `$metadata.json`.

## File split

- Split large libraries by change rate and audience: foundations (tokens, colors, typography), components (connecting foundations), and shared utilities/icons when reused across products.
- Keep non-reusable reference material (screenshots, audits, explorations) in a separate unpublished file connected to the library so consumers do not load reference images.

## Tokens

- Order sets by precedence (later sets override earlier, e.g. base → mode → preset/brand).
- Use theme groups for independent axes (mode, brand, density, contrast): one active theme per group, groups combine without combinatorial explosion.
- Name tokens with full-word dot paths mapping code variables (e.g. `color.primary-foreground` for `--primary-foreground`); Penpot nests dot paths in the Tokens panel.
- Use `{token.path}` references (case-sensitive) where code aliases variables. Mirror only the tiers the source defines; do not invent unused primitive tiers.

## Components

- Main components **must** live on the canvas to be shared; deleting from canvas deletes from the library and vice versa.
- Group by function using slash paths (`form/input/text`) — swap menus offer same-group components first.
- Components must be on the **same page** to combine into variants; keep layer names, types, and hierarchy identical across variants so overrides survive switching.
- Annotations on main components appear on instances and in Inspect.

## Documentation and versioning

- Add a ~1390×930 cover board (name, purpose, version, last-updated date) — Penpot uses it as the file thumbnail.
- Document components on the canvas beside their main components; omit canvas boards for colors and typographies (the Assets panel shows them).
- For breaking changes, publish a new versioned library file rather than pushing breaking updates through Updates.
