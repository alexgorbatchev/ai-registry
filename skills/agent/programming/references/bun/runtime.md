# Bun runtime

## Native APIs

Prefer native Bun APIs over Node.js stdlib (`fs`, `child_process`, `crypto`, `zlib`) and third-party npm packages whenever native APIs meet the requirement.

- **Directory exception:** `node:fs/promises` is approved for directory operations (`mkdir`, `readdir`); use `Bun.file` and `Bun.write` for files.
- **React projects:** Read [Bun React Compiler](react-compiler.md) for Bun's native React Compiler setup and the mandatory React lint/format policy.

| Avoid | Prefer in Bun |
| :--- | :--- |
| `fs` file I/O | `Bun.file`, `Bun.write`, `Bun.file(path).delete()` |
| `child_process` | `Bun.$`, `Bun.spawn`, `Bun.spawnSync` |
| `http`, `express`, `fastify`, `ws` | `Bun.serve` (including native `websocket`) |
| `esbuild`, `rollup`, `webpack` | `Bun.build` |
| `better-sqlite3`, `sqlite3` | `bun:sqlite` (`Database`) |
| `@aws-sdk/client-s3` | `Bun.s3` / `S3Client` |
| `ioredis`, `redis` | `Bun.redis` / `RedisClient` |
| `tar`, `archiver`, `pako` | `Bun.Archive`, `Bun.{gzipSync,gunzipSync,deflateSync,inflateSync,zstdCompress*,zstdDecompress*}` |
| `bcrypt`, `argon2` | `Bun.password` |
| `cheerio`, `jsdom` (HTML rewrites) | `HTMLRewriter` |
| `glob`, `fast-glob` | `Bun.Glob` |
| `dotenv` | Built-in `.env` autoloading (`Bun.env` / `process.env`) |
| `uuid`, `semver`, `strip-ansi`, `string-width`, `wrap-ansi`, `which` | `Bun.randomUUIDv7`, `Bun.semver`, `Bun.stripANSI`, `Bun.stringWidth`, `Bun.wrapAnsi`, `Bun.which` (plus `Bun.sleep`, `Bun.deepEquals`, `Bun.escapeHTML`, `Bun.peek`, `bun:jsc` `serialize`/`deserialize`) |

Non-obvious native behaviors:

- **`bun:sqlite`:** Enable `PRAGMA journal_mode = WAL;`. Pass `{ strict: true }` to `new Database(path, { strict: true })` to bind `{ id }` without placeholder prefixes; otherwise Bun requires matching prefixes such as `{ $id }`.
- **`Bun.S3Client`:** `new Response(s3file)` emits a `302 Found` redirect to a presigned URL rather than proxying bytes through the server.
- **`Bun.RedisClient`:** Requires Redis/Valkey 7.2+ (RESP3). Once subscribed to Pub/Sub, a client can only run subscription commands; use `.duplicate()` for subscriber connections and `.send(cmd, args)` for commands without helper methods.

## Developer workflows

Define development tasks as `justfile` recipes under the [task automation contract](../cli/best-practices.md#task-automation-justfile), using the [Bun justfile](justfile.md) template. In workspaces, put component recipes in package-local justfiles and coordinate them through root `mod` declarations; see [Modular justfiles](../just/modular-justfiles.md).

## Build storage and temporary files

- Keep artifacts owned by the current task at or below **5 GB (5,000,000,000 allocated bytes)** in total: task-created temporary files, build outputs, test/coverage/profiling artifacts, and caches dedicated to that task. Count across checkout, worktrees, and external output paths; moving them does not reset the budget. Keep the same task baseline across retries, resumed sessions, and agent handoffs, and count physical storage once without adding nested totals.
- Exclude pre-existing artifacts, other tasks' outputs, shared/global build and transpiler caches, downloaded dependencies, installed tools, and runtime data (sessions, credentials, databases). A shared cache or output directory exceeding 5 GB does not by itself block task work or authorize cleanup.
- Inspect package scripts, output paths, and environment overrides to identify task-owned artifacts. Baseline reused output directories, measure attributable task artifacts before and after artifact-producing runs, and monitor long-running commands without charging the entire reused directory to the task. If concurrent writes prevent reliable attribution, report that limitation and continue while actual filesystem space permits; uncertain ownership never authorizes deletion.
- At the task limit, pause only operations that would increase counted artifacts. Remove verified task-owned disposable files and remeasure while continuing independent authorized work. If required task artifacts still cannot fit, preserve them and report their paths, sizes, affected operations, and the required budget or scope decision. Actual filesystem exhaustion is a separate blocker even when caused by excluded storage.
- For a Bun build, create a unique command-owned `.tmp/` child and scope `TMPDIR` to that build; remove it after the build and its children finish, including on failure or cancellation. Keep `bun test` on the system temporary directory rather than inheriting a project-local `TMPDIR`, `TMP`, or `TEMP`; tests remove their own fixtures under shared test-cleanup rules. Use a short unique per-run directory for Unix sockets. Perform final cleanup before handing off the task without waiting for an inactivity threshold.
- Remove task-owned completed scratch experiments, obsolete build variants, and intermediate test/coverage/profile files promptly once consumed or retained outside disposable storage. Preserve source, fixtures, manifests, lockfiles, requested deliverables, and required diagnostic evidence; count retained task-created generated files toward the task budget.
- Inspect ownership, tracked contents, symlinks, and active build/dev-server consumers before deletion. Remove exact task-owned disposable paths; never wipe `.tmp`, `dist`, `.output`, or caches by name. Preserve other agents' artifacts and runtime data; the task budget grants no authority to delete or reconfigure shared storage.
- Reuse normal shared build/transpiler caches. Do not create a fresh cache per command, clear caches before builds, or apply the 5 GB task limit to shared caches. Inspect their sizes or change retention only for separately authorized cache maintenance or diagnosis of actual disk pressure, coordinating consumers first.
- Package-manager downloads and `node_modules` are excluded dependency storage. Do not run `bun pm cache rm`, remove dependencies, or wipe Bun's installation directory to satisfy the task budget. Preserve offline/private dependencies and installed tools, and verify any authorized cleanup's exit status and remaining task-owned allocations.

Verify installed behavior against [Bun environment variables](https://bun.sh/docs/runtime/environment-variables), [bundler settings](https://bun.sh/docs/bundler), and [package-cache commands](https://bun.sh/docs/pm/cli/pm) before changing paths or cleanup flags.

## Linting & Formatting

Use **`bun lint`**, **`bun fmt`**, **`bun check`**, and **ts-unused** in every Bun project. The first three are built into Bun 1.5.0 or newer (`bun format` and `bun typecheck` do not exist), so add no `oxlint` or `oxfmt` package, and raise any older Bun version in CI, `packageManager`, or setup docs. Install `ts-unused` as a `package.json` `devDependency`:

```sh
bun add -D "ts-unused@github:alexgorbatchev/ts-unused#<sha>"
```

Find the `ts-unused` SHA under **The owner's packages** in [Libraries and dependencies](../../SKILL.md#libraries-and-dependencies).

Commit `package.json` and `bun.lock`, and run `bun install` on setup. Invoke installed binaries with `bun run <tool>` inside recipes; do not use `bun x`, `bunx`, or `--no-install` for these tasks.

- **`--no-script`:** Pass it to `bun lint`, `bun fmt`, and `bun check` in recipes and scripts; without it a `package.json` script named `lint`, `fmt`, or `check` runs instead of the built-in.
- **Config files:** `bun lint` and `bun fmt` read `oxlint.config.ts`, `oxfmt.config.ts`, `.oxlintrc.json`, and `.oxfmtrc.json`. Where none exists, pass `--flavor=oxlint` and `--flavor=oxfmt`, because the defaults differ. `--config` honors only a recognized name (`oxlint.config.ts` or a `.json` file for lint), and an `oxlint.config.ts` inside a linted directory applies to that directory even when a root ignore pattern covers it.
- **Explicit file lists:** `bun fmt` fails on a passed file it cannot format unless given `--ignore-unknown --no-error-on-unmatched-pattern`; `bun lint` fails when nothing matches.
- **Existing projects:** `bun lint --doctor` and `bun fmt --doctor` list what runs natively and which packages `bun remove` can drop. Config files must stop importing from `oxlint` or `oxfmt`. Keep `typescript` while anything imports its compiler API or a build emits with `tsc`. Bun 1.5.0 lacks some oxlint rules (jest `padding-around-*`, `no-useless-return`), so check a project that enables them.
- **React projects:** Mandatory **`@alexgorbatchev/typescript-ai-policy`** using `oxlint.config.ts` and `oxfmt.config.ts` factories; see [Required React Policy](react-compiler.md#required-react-policy).
- **Non-React projects:** Commit `.oxlintrc.json` and `.oxfmtrc.json`, preserving existing formatting conventions where policy permits. Replace superseded lint/format stacks rather than maintaining duplicates.
- **Recipes:** Expose formatting, lint, `typecheck` (`bun check`), `unused`, and `bun test` via [Bun justfile](justfile.md).
- **`ts-unused`:** Keep `unused` in `check` for every Bun project, pointed at a `tsconfig.json` covering project source (each relevant package config in workspaces). Use `unused.config.ts` with `defineConfig` from `ts-unused` when needed, enable `packageMode` for published library entrypoints, and restrict exclusions to verified external consumers or generated files; never suppress findings merely to pass `check`. Keep mutating `ts-unused fix` out of `check`.

Consult the [ts-unused](https://github.com/alexgorbatchev/ts-unused#readme), [Oxlint](https://oxc.rs/docs/guide/usage/linter/config.html), and [Oxfmt](https://oxc.rs/docs/guide/usage/formatter/config.html) docs before configuring rules or options.
