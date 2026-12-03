# REA

Shared, opt-in [REA](https://github.com/morluto/rea) for Codex, Claude Code, Pi, OpenCode and Antigravity. Every harness declares the `rea` MCP server switched off, so ordinary launches do not start it, and receives a `use-rea` skill with its own activation procedure. No project installation is required. Existing REA-enabled sessions must be closed or restarted to release their server.

## Parts

- `instructions.md` is the shared body of every `use-rea` skill: each `harnesses/<target>/skills/agent/use-rea/SKILL.md` adds the harness's activation steps and includes it with `<%- include('/tools/rea/instructions.md') %>`.
- `harnesses/codex/config.toml`, `harnesses/opencode/opencode.jsonc`, `harnesses/pi/mcp.json` and `harnesses/antigravity/mcp_config.json` declare `rea` disabled. Codex also forwards `GHIDRA_INSTALL_DIR` and `JAVA_HOME` when present; the other clients inherit their launch environment.
- Claude Code has no globally registered REA server (`harnesses/claude-code/claude.json` declares none). The skill's `assets/mcp.json` supplies the opt-in entry.
- Pi's `harnesses/pi/skills/agent/use-rea/scripts/enableRea.ts` registers `rea-session` for one invocation through Pi's `registerMcpServer` API (Pi 1.6). It is loaded explicitly, never discovered globally, and uses its own name so the disabled `rea` entry does not take precedence.
- `tool.json` owns `rea-agents` and `reverse-engineer-anything`, so harness edits to these entries sync back here.

| Harness | Activation | Lifetime |
| --- | --- | --- |
| Codex | `codex -c 'mcp_servers.rea.enabled=true'` | That invocation |
| Claude Code | `claude --mcp-config .output/claude-code/skills/use-rea/assets/mcp.json` (path relative to registry root) | That invocation |
| Pi | `pi -e .output/pi/skills/use-rea/scripts/enableRea.ts` (path relative to registry root) | That invocation |
| OpenCode | Connect `rea` in the MCP panel (`/mcps` in current OpenCode, `/mcp` in V1) | Running connection; disconnect when finished |
| Antigravity | `agy mcp enable rea`, start the intended session, then restore `agy mcp disable rea` | Global until disabled again |

The generated skills reference these files by absolute registry-managed paths (`output_dir`), so they work from any project.

## Version pin

When enabled, every harness launches `bun x rea-agents@6.10.1 mcp`: Bun retrieves the package, which runs under Node, not Bun's runtime. REA 6.10.1 requires Node 22.23.4+, 24.22.1+ or 26.12.1+, and Ghidra 12.2 or newer within the 12.x line for its Ghidra provider. A connected MCP server alone does not establish native-provider readiness.

The pin appears in each harness's MCP declaration, the Claude Code `assets/mcp.json`, Pi's `enableRea.ts` and `instructions.md`. Upgrade them together with the generic workflow, vendored separately at `skills/agent/reverse-engineer-anything` from upstream tag `rea-agents-6.10.1` (commit `8bb01b514ac766c0c3ecc8f362bd38186eaec9c2`, MIT license) and tracked in `skills-lock.json`; update it through the registry's external-skill workflow.

## Removal

Deleting this directory removes the MCP entries and `use-rea` skills on the next build and bootstrap. To retire REA completely, also remove the vendored `skills/agent/reverse-engineer-anything` and its `skills-lock.json` entry.
