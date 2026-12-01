# OpenCode Storage Format

OpenCode stores session history in SQLite, with legacy JSON files on older installs.

## SQLite (`${XDG_DATA_HOME:-~/.local/share}/opencode/opencode.db`)

Core tables (alongside `opencode.db-shm` and `opencode.db-wal`):

- `project`: `id`, `worktree` (normalized git worktree root, or `/` for global), `name`, `sandboxes`
- `session`: `id` (`ses_*`), `project_id`, `parent_id` (`NULL` = main session; non-null = subagent), `directory`, `title`, `time_created`, `time_updated`
- `message`: `id` (`msg_*`), `session_id`, `time_created`, `data` (JSON blob)
- `part`: `id` (`prt_*`), `message_id`, `session_id`, `time_created`, `data` (JSON blob)

JSON fields inside `message.data` (`json_extract(message.data, ...)`):

- Role: `$.role` (`user` or `assistant`)
- Model and cost (assistant): `$.modelID`, `$.providerID`, `$.cost`
- Timing (assistant): `$.time.created`, `$.time.completed`
- Tokens: `$.tokens.input`, `$.tokens.output`, `$.tokens.cache.read`, `$.tokens.cache.write`, `$.tokens.total`

JSON fields inside `part.data` (`json_extract(part.data, ...)`):

- Content: `$.type` (`text`, `tool`, etc.), `$.text`
- Tool and optional MCP metadata: `$.tool`, `$.server`, `$.state.metadata.*`

When reconstructing multi-part messages, join `session -> message -> part` and order by `m.time_created, p.time_created`.

## Legacy JSON (`${XDG_DATA_HOME:-~/.local/share}/opencode/storage/`)

```text
storage/
├── session/{project_id}/{session_id}.json
├── message/{session_id}/{message_id}.json
└── part/{message_id}/{part_id}.json
```

Key casing quirk: legacy JSON uses camelCase `session.parentID` (`null` = main session) instead of SQLite's snake_case `parent_id`, with `message.role`, `message.time.created`, `part.type`, and `part.text`.
