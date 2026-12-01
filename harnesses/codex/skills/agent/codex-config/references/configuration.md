# Codex configuration reference

Snapshot entrypoint: `<%- repo_root %>/harnesses/codex/docs/config.md` (with `authentication.md`, `sandbox.md`, `execpolicy.md`, `skills.md`, `agents_md.md`, `example-config.md`). Confirm volatile keys against `https://developers.openai.com/codex/config-reference`.

## Targeted surfaces

- Per-agent role overrides: `agents.<name>.config_file`
- Per-app or per-tool gating: `[apps]`, `[apps.<id>.tools.<tool>]`
- Per-skill enable/disable without deleting: `[[skills.config]]` (`path`, `enabled`)
- Reusable filesystem/network policy: `default_permissions` + `[permissions.<name>]`
- Project trust override: `projects.<path>.trust_level`

## Key families

- **Models and providers:** `model`, `model_provider`, `service_tier`, `oss_provider`, `review_model`, `openai_base_url`, `model_catalog_json`, `model_context_window`, `model_auto_compact_token_limit`, `tool_output_token_limit`.
  - Custom providers live under `[model_providers.<id>]` (`name`, `base_url`, `wire_api = "responses"`, optional `[model_providers.<id>.auth]` with `command`, `args`, `timeout_ms`, `refresh_interval_ms`).
  - Reserved provider IDs cannot be redefined: `openai`, `ollama`, `lmstudio`.
- **Reasoning and behavior:** `model_reasoning_effort`, `plan_mode_reasoning_effort`, `model_reasoning_summary`, `model_supports_reasoning_summaries`, `model_verbosity`, `personality`.
- **Instructions and root discovery:** `developer_instructions`, `model_instructions_file`, `compact_prompt`, `experimental_compact_prompt_file`, `project_doc_max_bytes`, `project_doc_fallback_filenames`, `project_root_markers`.
  - `model_instructions_file` replaces built-in instructions (not additive). `instructions` is reserved; use `model_instructions_file` or `AGENTS.md`.
  - `project_root_markers = []` disables parent-directory discovery and treats cwd as project root.
- **Approvals and sandboxing:** `approval_policy`, `approvals_reviewer`, `sandbox_mode`, `allow_login_shell`, `[sandbox_workspace_write]` (`writable_roots`, `network_access`, `exclude_tmpdir_env_var`, `exclude_slash_tmp`).
  - `approval_policy` accepts string modes or a granular object independently allowing or auto-rejecting sandbox escalation, rules, MCP elicitations, `request_permissions`, and skill approval.
  - `approvals_reviewer = "auto_review"` routes eligible approvals through automatic review instead of prompting the user.
  - Do not casually add the home directory to `writable_roots`; it conflicts with protected Codex state paths and can expose credentials.
- **Named permission profiles:** `default_permissions`, `[permissions.<name>.filesystem]`, `[permissions.<name>.network]`.
  - Built-in profiles use a leading colon: `:read-only`, `:workspace`, `:danger-no-sandbox`. Custom profile names omit the colon and require matching `permissions` tables.
  - Filesystem values are `read`, `write`, or `none`. `":project_roots"` scopes rules relative to detected project roots (e.g. `":project_roots" = { "." = "write", "**/*.env" = "none" }` with `glob_scan_max_depth`).
  - Network tables support `enabled`, `mode` (`limited` vs full), `domains`, Unix sockets, SOCKS5 exposure, local binding, and upstream proxies.
- **Shell environment:** `[shell_environment_policy]` (`inherit`, `include_only`, `exclude`, `set`, `ignore_default_excludes`, `experimental_use_profile`), `background_terminal_max_timeout`.
  - `ignore_default_excludes = true` disables default filtering of variables containing `KEY`, `SECRET`, or `TOKEN`; treat as sensitive.
- **Profiles and agents:** `profile`, `[profiles.<name>]` (can override model/provider, reasoning, personality, instruction files, service tier, web search, Windows sandbox, features, OSS provider); `[agents]` (`max_threads`, `max_depth`, `job_max_runtime_seconds`) and `agents.<name>.{description,config_file,nickname_candidates}`.
- **Hooks:** inline `[hooks]` in `config.toml` or sibling `hooks.json`, gated by `[features].codex_hooks`.
- **MCP servers and OAuth:** `mcp_oauth_callback_port`, `mcp_oauth_callback_url`, `mcp_oauth_credentials_store`, `[mcp_servers.<id>]` (`command`, `args`, `cwd`, `url`, `enabled`, `required`, `enabled_tools`, `disabled_tools`, `env`, `env_vars` with structured `source = "local" | "remote"`, `http_headers`, `env_http_headers`, `scopes`, `oauth_resource`, `startup_timeout_sec`, `startup_timeout_ms`, `tool_timeout_sec`, `bearer_token_env_var`, `experimental_environment = "remote"`).
  - `required = true` fails startup or resume if the server cannot initialize.
- **Apps and connectors:** `[apps._default]`, `[apps.<id>]`, `[apps.<id>.tools.<tool>]` (approval modes: `auto`, `prompt`, `approve`), `[tool_suggest]`.
- **Web search and memories:** `web_search` (`disabled` | `cached` | `live`), `[tools]` / `tools.web_search` (context sizing, allowed domains, approximate location), `profiles.<name>.web_search`; `[memories]` (`generate_memories`, `use_memories`, `disable_on_external_context`, `extract_model`, `consolidation_model`, rollout/retention/rate-limit keys; gated by `[features].memories`).
  - Legacy `[features].web_search*` flags are deprecated.
- **Features (`[features]`):** `apps`, `codex_hooks`, `enable_request_compression`, `fast_mode`, `memories`, `multi_agent`, `personality`, `prevent_idle_sleep`, `shell_snapshot`, `shell_tool`, `skill_mcp_dependency_install`, `undo`, `unified_exec` (replaces legacy `experimental_use_unified_exec_tool`).
- **Observability, telemetry, and history:** `[otel]` (`exporter`, `trace_exporter`, `metrics_exporter`, `log_user_prompt`), `[analytics]`, `[feedback]`, `[history]`, `log_dir`, `sqlite_home`.
  - OTel export is opt-in, while `[analytics]` can be enabled independently. `otel.log_user_prompt = true` exports raw user prompts; treat as privacy-sensitive.
- **Auth, UI, and Windows:**
  - Login/workspace routing (distinct from `[model_providers.*]`): `cli_auth_credentials_store`, `chatgpt_base_url`, `forced_login_method`, `forced_chatgpt_workspace_id`.
  - UI/UX: `[tui]`, `[tui.keymap.global]`, `[tui.keymap.composer]`, `file_opener`, `notify` (external command receiving a JSON payload), `hide_agent_reasoning`, `show_raw_agent_reasoning`, `disable_paste_burst`, `notice.*`.
  - Windows: `[windows]` (`sandbox` — `elevated` recommended, `sandbox_private_desktop`), `windows_wsl_setup_acknowledged`.

## Admin-managed `requirements.toml`

Check managed requirements first when a config value "won't stick." Supported constraints include:

- Allowlists: `allowed_approval_policies`, `allowed_approvals_reviewers`, `allowed_sandbox_modes`, `allowed_web_search_modes`
- Managed `[features]` pins and `guardian_policy_config` (overrides local `[auto_review].policy`)
- Restricted managed hooks and MCP allowlisting by server identity (`command` or `url`)
- Admin filesystem deny-read lists and host-pattern `remote_sandbox_config[]`
- Restrictive prefix command rules (can force `prompt` or `forbidden`, never `allow`)
