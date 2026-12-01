---
name: pi-debug
description: Use when diagnosing, troubleshooting, or debugging Pi Coding Agent (`pi`) issues, including provider errors, model catalog refresh failures, HTTP 403/401 auth blocks, missing or broken extensions, MCP errors, corrupted session state, or subagent failures.
author: alexgorbatchev
metadata:
  created_on: 2026-08-23 13:50
  last_modified: 2026-12-01 11:00
  status: current
---

Pi stores live config, credentials, cached models, and sessions under `PI_HOME="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}"`. Never print raw `auth.json`, `mcp.json` secret headers/env values, or credential environment variables in transcripts or logs.

## Gather ground-truth state

Inspect `settings.json`, redacted `auth.json` metadata, and cached `models-store.json`:

```bash
PI_HOME="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}"
cat "$PI_HOME/settings.json"
node -e '
  const fs = require("fs"), dir = process.env.PI_CODING_AGENT_DIR || `${process.env.HOME}/.pi/agent`;
  const authPath = `${dir}/auth.json`;
  if (fs.existsSync(authPath)) {
    const auth = JSON.parse(fs.readFileSync(authPath, "utf8"));
    console.log("auth.json:", Object.fromEntries(Object.entries(auth).map(([k, v]) => [k, { type: v?.type, hasKey: Boolean(v?.key), envKeys: Object.keys(v?.env ?? {}) }])));
  }
  const storePath = `${dir}/models-store.json`;
  if (fs.existsSync(storePath)) {
    const store = JSON.parse(fs.readFileSync(storePath, "utf8"));
    for (const [p, s] of Object.entries(store)) console.log(p, "models:", s.models?.length || 0, "sample:", s.models?.[0]?.id, s.models?.[0]?.baseUrl);
  }
'
```

Also inspect active provider env vars (redacting values) and recent `.jsonl` session transcripts under `"$PI_HOME/sessions/"`. Verify provider reachability directly with `curl` against `$LITELLM_BASE_URL/v1/chat/completions` (sending `Authorization: Bearer ...` and `User-Agent: pi/<version>`) before debugging Pi internals.

## Provider, auth, and LiteLLM

- **Credential resolution order:**
  1. `"$PI_HOME/auth.json"` (explicit `/login` or manual JSON: `{ "<provider>": { "type": "api_key", "key": "sk-...", "env": { "LITELLM_BASE_URL": "https://..." } } }`).
  2. Environment variables (`LITELLM_API_KEY`, `LITELLM_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `GEMINI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY`).
  3. Helper command (`LITELLM_API_KEY_HELPER`, executable printing a bearer token to stdout).
  - `no credentials for litellm. Run /login litellm or set env vars.`: populate `auth.json` or export `LITELLM_API_KEY`.
- **LiteLLM model discovery order (`pi-provider-litellm`):** `GET /model/info` (rich admin metadata) -> `GET /v1/models` (OpenAI-compatible fallback on 401/403/404) -> `GET /health` (legacy fallback).
  - `"Saved API key for X, but its model catalog could not be refreshed; using cached models"`: discovery fetch failed or timed out; test `$BASE_URL/v1/models` with `curl` and increase timeout via `LITELLM_DISCOVERY_TIMEOUT_MS=15000`.
  - `"Invalid model name passed in model=X"`: model appears in global `/model/info` but the virtual key lacks permission in `/v1/models`; update key model permissions in LiteLLM admin (`/key/update`).
  - Stale cached base URLs or capabilities: delete `"$PI_HOME/models-store.json"` to force fresh discovery on next startup.
- **HTTP 403 `"Your request was blocked."` (Cloudflare WAF User-Agent block):** Pi's OpenAI completions adapter uses the official `openai` JS SDK, which sends `User-Agent: OpenAI/JS <version>`. Confirm by comparing `curl` with `User-Agent: OpenAI/JS ...` vs `User-Agent: pi/<version>`. Fix in `settings.json` under the nested provider path (top-level `litellm.headers` is silently ignored by `pi-provider-litellm`):
  ```json
  {
    "litellm": {
      "providers": {
        "litellm": {
          "headers": {
            "User-Agent": "pi/1.0.4"
          }
        }
      }
    }
  }
  ```
- **Gemini 2.5 / 3.x `thought_signature` error (`Function call is missing a thought_signature in functionCall parts`):** Multi-turn tool history through LiteLLM requires LiteLLM proxy `>=v1.99.0`, proxy env vars `LITELLM_GEMINI_THOUGHT_SIGNATURE=True` and `LITELLM_DROP_PARAMS=True`, and `drop_params: true` on Gemini/Gemma entries in proxy `config.yaml`.
- **Direct provider mismatch (403/401):** Selecting `google/<model>` instead of `litellm/<model>` hits Google directly without direct credentials; switch to `litellm/<model>` or set `defaultProvider: "litellm"`.

## Extensions and MCP

- Extensions load from `settings.json` `packages` (`npm:<package-name>`) during startup before TUI paint, registering providers (`pi.registerProvider`), tools (`pi.registerTool`), and hooks (`pi.on("session_start", ...)`). Init errors or timeouts log a warning and continue.
- To inspect an external extension, scope local checks to its configured paths, look up metadata and repo links at `https://pi.dev/packages/<package-name>`, and fetch raw source from `https://raw.githubusercontent.com/<owner>/<repo>/main/src/...`.
- **`HTTP 303 See Other` on `/mcp-rest/tools/list` (PocketID/SSO on LiteLLM):** `pi-provider-litellm` probes `/mcp-rest/tools/list`, `/mcp-rest/tools/call`, `/claude-code/marketplace.json`, and `/v1/skills`. Disable them in `settings.json` when behind SSO:
  ```json
  {
    "litellm": {
      "mcp": { "enabled": false },
      "skills": { "enabled": false }
    }
  }
  ```

## Sessions and storage

- Session transcripts live under `"$PI_HOME/sessions/"` (per workspace slug) as `<ISO-8601-Timestamp>_<Session-UUID>.jsonl`.
- Key JSONL events: `session` (v3, `id`, `cwd`), `model_change` (`provider`, `modelId`), and `message` (`role`, `api`, `provider`, `model`, `stopReason`: `stop` | `length` | `toolUse` | `aborted` | `error`, and raw provider `errorMessage`).
- **Mid-session provider switch (`403`/`400` or `INVALID_ARGUMENT: missing thought_signature`):** Switching providers mid-session (e.g. `google` -> `litellm`) retains prior assistant turns with Google's `textSignature`, which LiteLLM's converter does not translate into `provider_specific_fields.thought_signatures`. Start a fresh session (`pi --session fresh`) or truncate the offending entries in the `.jsonl` file.

## Local registry repairs

- Never edit `.output/pi/` directly (`Build cancelled. Generated outputs changed outside the build`). Edit sources under `harnesses/pi/` and run `just build && just bootstrap`; do not bypass reconciliation with `--yes`/`-y`.
- `harnesses/pi/settings.json` is a synced settings file (`lastChangelogVersion` and `extensionChangelogVersions` stay live-only); `mcp.json` env values and headers stay live-only.
