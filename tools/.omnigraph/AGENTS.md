# Omnigraph memory

Disabled. To enable it, rename `tools/.omnigraph` to `tools/omnigraph`, run `just build`, and apply it with `just bootstrap -y` from the primary checkout.

The overlay holds one skill, `skills/agent/omnigraph-memory/SKILL.md`, which recalls and saves project memories through the Executor MCP server's `tools.omnigraph.recall` and `tools.omnigraph.remember` tools on the `workspace` graph, keyed by the repository's `owner/repo`. It has no hooks, settings layers or `tool.json`, so no `requires` check skips it where Executor is missing; the skill itself tells the agent to skip memory access when Executor needs sign-in or the tools are unavailable.

`system/system.md` has no rule that loads the skill. Enabled, it loads only when its description matches the task; automatic recall at session start and saving at the end of every turn need a rule in the shared system prompt.
