# Agent Pages guard

Tool overlay that keeps Claude Code, Codex and Antigravity sessions working through an Agent Pages board: it lists the session's work when the session starts, delivers the owner's answers and comments on each prompt, denies the built-in question tool in favor of the `ask` tool, and keeps a turn open once when a held card has no note since the turn began.

- `hooks/agentPagesGuard.ts` is the guard. The build ships it beside the Claude Code harness hooks, so it is installed as `${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/agentPagesGuard.ts`, the folder every harness's registry hooks run scripts from.
- `harnesses/claude-code/settings.json` registers it on `SessionStart`, `UserPromptSubmit`, `PreToolUse` and `Stop` with `claude_code` as the argument.
- `harnesses/codex/config.toml` registers it on the same four events with `codex`, and turns off Codex's built-in question tool (`tools.experimental_request_user_input.enabled = false`) so it is gone even before the hooks are approved. Codex runs these hooks only after each is approved once per machine with `/hooks`, and again after it changes; bootstrap names every registry hook that still needs approval.
- `harnesses/antigravity/hooks.json` declares the named `agent-pages` entry with `antigravity` as the argument; bootstrap writes it into `~/.gemini/config/hooks.json`. Antigravity runs global hooks without an approval step.
- `tool.json` marks `agentPagesGuard.ts` as this tool's, so harness edits to these entries sync back into this directory.

## Behavior

A per-harness adapter turns the harness's hook input into the guard's events and its decisions back into the harness's output. The guard finds the instance in `AGENT_PAGES_URL`, else in the `DEFAULT_URL` export of the installed agent-pages tool server (`agent-pages/scripts/agent-pages.ts` under the Claude Code or shared agent skills folder), and does nothing without either. Hosts such as T3 Code start sessions without the login shell's environment, and hooks inherit the harness process environment, not the agent's shell snapshot, so the variable alone leaves T3 sessions unguarded. It signs in with `AGENT_PAGES_COOKIE`, `AGENT_PAGES_COOKIE_COMMAND`, or the installed `homelab-access` skill for an HTTPS instance, and sends the session, repository, and T3 thread headers the agent-pages tool server sends, so its calls count as the session's heartbeat.

- **SessionStart** adds the rule (work, ask and report through the agent-pages tools) and the session's held cards, the repository project's queued cards, and their answers no agent has received.
- **PreToolUse** denies the built-in question tool and points at the `ask` tool. The Claude Code and Codex matchers (`^(.*_)?AskUserQuestion$`, `^(.*_)?request_user_input(_async)?$`) match by suffix because T3 Code can proxy the tool under another name; Claude Code treats a matcher with characters beyond letters, digits, `_` and `|` as a regular expression.
- **UserPromptSubmit** records when the turn began and adds the owner's answers and comments on the session's own subscriptions, leaving out events a webhook already delivered, then acknowledges them.
- **Stop** blocks once per turn (`stop_hook_active`, plus the blocked turn recorded beside its start) when a held card has no note since the turn began, or when the final message ends on a question and the session published no decision this turn. Subagent turns are not checked.
- It fails open: when Agent Pages is unreachable, refuses the sign-in, errors, or takes longer than 2.5 s in total, it allows the call or stop and adds one line saying what was skipped. Turn records live in `${XDG_STATE_HOME:-~/.local/state}/agent-pages-guard/` and are pruned after a week.

## Antigravity

The entry runs the guard on `SessionStart`, `PreInvocation`, `PreToolUse` matching `ask_question`, and `Stop`. Antigravity's input uses camelCase (`hookEventName`, `conversationId` as the session, `toolCall.name`, `cwd`, else the first of `workspacePaths`). Verified against CLI 1.5.21, which the adapter depends on:

- `PreToolUse` must answer with a decision: the CLI denies the tool on `{}` and on any nonzero exit. The guard therefore always prints `{"decision":"allow"}` or `{"decision":"deny","reason":…}` and, when it fails, prints its neutral answer and exits 0 instead of 1.
- There is no prompt-submit event. `PreInvocation` fires before every model call, and its `invocationNum` restarts at 0 on each user turn, so the turn starts at `invocationNum` 0 and later calls return `{}` at once. Context goes in as an injected system message (`injectSteps[].systemMessage.systemMessage`), which stays in the conversation, so the guard injects only when it has something new.
- `Stop` has no final message. The guard reads the current turn's last `PLANNER_RESPONSE` from the transcript named by `transcriptPath` (`transcript_full.jsonl`), stopping at the turn's `USER_INPUT`. `continuationActive` stays false on a continued stop, against the documentation, so `executionNum` above 0 marks a continuation. Only `terminationReason` `NO_TOOL_CALL` is checked; `decision: "continue"` with a `reason` keeps the turn going, and `{"decision":""}` lets it end. The stop output has no notice field, so an unreachable board is not reported there.
- `SessionStart` fires only for a new conversation, not when `--conversation` resumes one.

T3 Code sessions read Antigravity's hooks from their own provider folders; the `t3code-antigravity` tool links them to the global file.

## Development

`just check` in this directory checks formatting, lint, and the tests in `__tests__/` with the 90% line and function coverage gate over `hooks/`; root `just check`, `just test` and `just coverage` reach it through `just tools <recipe>`, and root `just typecheck` covers its types. Tests use the registry-cli fixture factories through `__tests__/fixtures.ts` and its command supervisor.

Delete this directory to remove the guard from every harness.
