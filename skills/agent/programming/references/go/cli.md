# Go CLI

Go implementation of [CLI best practices](../cli/best-practices.md); read that reference first. Provision new Go CLIs with `go-scaffold` (available in `$PATH`).

## Framework: Cobra + `cobra-help-tree/v4`

Use `github.com/spf13/cobra` with `github.com/alexgorbatchev/cobra-help-tree/v4` in place of standard Cobra help. Never use stdlib `flag` or manual `os.Args` parsing.

Wire all `cobra-help-tree/v4` capabilities through `cobrahelptree.SetupWithOptions`:

- **Positional args & agent metadata (`Catalog`)**: map full command paths (e.g., `"<app-name> user create"`) in `cobrahelptree.TechCatalog` using `ArgSpec{Name, Description}`, `MutatesDB`, and `Metadata`.
- **Hide generated commands (`Tree`)**: set `TreeOptions{HideGeneratedCommands: true}` so Cobra's auto-generated `completion` subtree is omitted from human help.
- **Agent skill command (`Skill`)**: set `Skill: cobrahelptree.SkillSource{Repository: "<owner>/<repo>", Branch: "<default-branch>"}` to register `<app-name> skill` and prepend the skill-reading alert to every `AGENT=1` help screen. Keep the skill only at `skills/<app-name>/SKILL.md` with frontmatter `name: <app-name>` — never embed it in the binary.
- **Skill drift test**: in tests, read `skills/<app-name>/SKILL.md` from disk and require `cobrahelptree.SkillOmissions(rootCmd, catalog, skill)` to return nothing so command, flag, argument, or catalog env-var drift fails tests.
- `cobra-help-tree/v4` provides aligned box-drawing tree help, terminal-width wrapping without truncation, compact `AGENT=1` output, `--help` on stdout, and usage errors on stderr.

```go
package main

import (
	"fmt"
	"os"

	cobrahelptree "github.com/alexgorbatchev/cobra-help-tree/v4"
	"github.com/spf13/cobra"
)

// Injected via -ldflags "-X main.version=1.2.3"
var version = "dev"

func main() {
	rootCmd := &cobra.Command{
		Use:   "<app-name>",
		Short: "<app-name> description",
		RunE:  func(cmd *cobra.Command, args []string) error { return cmd.Help() },
	}
	rootCmd.Version = version
	rootCmd.SetVersionTemplate("{{.Version}}\n")

	// Register subcommands, then document positional args & metadata:
	catalog := cobrahelptree.TechCatalog{
		"<app-name> user create": {
			Args:      []cobrahelptree.ArgSpec{{Name: "<name>", Description: "Login username for the new user"}},
			MutatesDB: true,
			Metadata:  map[string]string{"scope": "admin"},
		},
	}

	err := cobrahelptree.SetupWithOptions(rootCmd, cobrahelptree.HelpOptions{
		Catalog: catalog,
		Skill:   cobrahelptree.SkillSource{Repository: "<owner>/<repo>", Branch: "main"},
		Tree:    cobrahelptree.TreeOptions{HideGeneratedCommands: true},
	})
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := rootCmd.Execute(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
```

## `--version` Contract

`--version` must print ONLY the raw version string followed by a newline (e.g., `1.2.3\n` or `v1.2.3\n`) — no app name, `Version:` prefix, banner, or build timestamp. Put extended metadata behind a separate subcommand or flag (e.g., `<app-name> version --verbose`).

## Output Libraries

- **Terminal width**: query with `golang.org/x/term` (fallback 80 columns when stdout is not a TTY).
- **Tables**: render human-mode tables with `github.com/olekukonko/tablewriter`; in `AGENT=1` mode emit flat key-value or TSV lines with no tables or dividers.
