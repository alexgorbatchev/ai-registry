# Pencil library organization

Captured from Penpot's public "Pencil | Penpot Design System" file. When a live copy is connected, re-read it and prefer what it shows.

## Pages

Order:

1. `COVER`: one 900×600 `Cover` board.
2. `Getting started (you can delete this)`: onboarding board.
3. Component family pages named `↳ <Family>`, sorted alphabetically (e.g. `↳ Button`, `↳ Input`, `↳ Tabs`). Never copy upstream doubled spaces after `↳`.
4. `_Utilities`: main components for internal building blocks (measures, status icons, scrollbars, progress bar, header, specs, TODO).
5. `___`: empty separator page.
6. Application screen compositions (e.g. `Workspace`, `Workspace <Tab> Tab`).
7. `Main components`: main instances of icons and small shared components, kept off documentation pages.

## Showcase and spec boards

Each component page pairs showcase boards named after the family/type (`Button`, `Checkboxes`) with adjacent `_Utilities / Specs` boards:

- **Showcase board**: vertical flex, row gap 2, no fill. First child: `_Utilities / Header` (vertical flex with `_Utilities / Status / <Done|In progress|Needs review>` badge + `DS Utilities / Heading`). Then one board per type (`Button Primary`, `Button Secondary`), vertical flex gap 16, holding a component-path text label and a board of variant/state instances.
- **Spec board** (`_Utilities / Specs`, ~631 wide, vertical flex): `title` row (`DESIGN SPECS`) and `content` column (gap 24) with title + small section boards: `general description`, `usage`, `interaction`, `Types`, `Variants`, `props`, `dependencies`.

## Colors

Grouped by role then mode (` / `), with dotted identifiers prefixed `l.` (light), `d.` (dark), or `component.`, using ordinal suffixes (`primary`–`quaternary`) rather than hue names:

| Group path | Pattern |
| --- | --- |
| `Background / Light`, `Background / Dark` | `{l,d}.color.background.{primary..quaternary}` |
| `Foreground` | `d.color.foreground.{primary,secondary}`, `l.color.foreground.secondary` |
| `Accent / Light`, `Accent / Dark` | `{l,d}.color.accent.{primary..quaternary}` (+ `d.color.accent.primary.muted`) |
| `Status colors / {Error,Success,Warning,Info}` | `{l,d}.color.accent.<status>`, `{l,d}.color.background.<status>` |
| `Avatar colors` | `component.avatar.<hue>` |

Do not copy upstream defects (`l.color.accent.primary` duplicated with conflicting values; `d..color.accent.quaternary` double dot).

## Typographies

Seven root styles (no group path), Work Sans, letter spacing 0, no stored line height, named `<Role> <Size>`:

| Name | Size | Weight | Transform |
| --- | --- | --- | --- |
| `Display` | 36 | 400 | none |
| `Title L` | 24 | 400 | none |
| `Headline M` | 16 | 400 | uppercase |
| `Headline S` | 12 | 500 | uppercase |
| `Body L` | 16 | 400 | none |
| `Body M` | 14 | 400 | none |
| `Body S` | 12 | 400 | none |

## Components

Named by slash path with variant/state as the final segment:

- UI components: `<Mode> / <Family> / [<Type> / [<Content>]] / <State>` (e.g. `Dark / Button / Primary / Icon + Text / Hover`). Content variants: `Icon`, `Text`, `Icon + Text`.
- Fixed state vocabulary: `Default`, `Hover`, `Focus`, `Active`, `Disabled`, `Selected`, `Rename`, `Drag`, `Error`, `Success`, `Empty`, `Collapsed`, `Expanded`.
- Composites: `Dark / Workspace / <Area> / <Block>`.
- Icons: `Icons / <Category> / [<Size>] / <Name>` (16×16; sizes `S`, `M` as level or suffix).
- Internal/brand/docs: `_Utilities / …` (leading `_` sorts last, not for direct use), `Brand / <Mode> / <Logo>`, `DS Utilities / …`.

## Tokens

Upstream Pencil predates Penpot design tokens. When the target system has tokens, mirror Pencil's pages, showcase/spec boards, and component naming, but store values in token sets and themes per [source of truth](reusable-library.md#source-of-truth).
