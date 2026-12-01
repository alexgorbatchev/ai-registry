# TypeScript CLI

TypeScript implementation of [CLI best practices](../cli/best-practices.md). Read that reference first; this file covers only TypeScript library choices and runtime APIs.

- **Argument parsing:** Use `commander`, `citty`, or `yargs`. Never slice `process.argv` or parse arguments manually with regex loops.
- **Mode detection:** Read `process.env.AGENT` (from `node:process`), trimmed and lowercased, treating `"1"`, `"true"`, and `"yes"` as agent mode.
- **Terminal width:** Query `process.stdout.columns` (fallback `80` when unset or `<= 0`) for full-width human dividers and help wrapping; omit decorative dividers in agent mode.
- **Tabular output:** Render human-mode tables with `cli-table3`. In agent mode, print flat `key:value` lines with no borders or padding.
- **Tree output:** Render ASCII/box-drawing branches (`├── `, `└── `, `│   `) in human mode and indented bullets (`* `) in agent mode.
