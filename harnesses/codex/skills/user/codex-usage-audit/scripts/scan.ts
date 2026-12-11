import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";

type RecordValue = Record<string, unknown>;
export interface IUsage {
  cachedInput: number;
  uncachedInput: number;
  reasoningOutput: number;
  otherOutput: number;
  total: number;
}
export interface IRow extends IUsage {
  project: string;
  session: string;
  parent: string;
  model: string;
  timestamp: number;
  turn: string;
  objective: string;
  prompt: string;
  completion: string;
}
export interface IScan {
  rows: IRow[];
  files: number;
  roots: string[];
  diagnostics: Record<string, number>;
}

function record(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function object(value: unknown) {
  return record(value) ? value : {};
}

function string(value: unknown) {
  return typeof value === "string" ? value : "";
}

function token(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : 0;
}

function usage(value: unknown): IUsage {
  const row = object(value);
  const cachedInput = token(row.cached_input_tokens);
  const reasoningOutput = token(row.reasoning_output_tokens);
  const input = token(row.input_tokens);
  const output = token(row.output_tokens);
  return {
    cachedInput,
    uncachedInput: input - cachedInput,
    reasoningOutput,
    otherOutput: output - reasoningOutput,
    total: token(row.total_tokens) || input + output,
  };
}

function counters(value: unknown) {
  const row = object(value);
  return [
    row.input_tokens,
    row.cached_input_tokens,
    row.output_tokens,
    row.reasoning_output_tokens,
    row.total_tokens,
    row.cache_write_input_tokens,
  ].map(token);
}

export function decodeScan(value: unknown): IScan {
  if (!record(value) || !Array.isArray(value.rows) || !Array.isArray(value.roots) || !record(value.diagnostics)) {
    throw new Error("Invalid scanner result");
  }
  // The same bundled scanner produces the response on each host.
  return {
    rows: value.rows,
    roots: value.roots,
    files: token(value.files),
    diagnostics: Object.fromEntries(Object.entries(value.diagnostics).map(([key, count]) => [key, token(count)])),
  };
}

function compact(text: string, length: number) {
  return text.replace(/\s+/g, " ").trim().slice(0, length);
}

function prompt(content: unknown) {
  if (!Array.isArray(content)) return "";
  const text = content.map((part: unknown) => string(object(part).text)).join(" ");
  if (
    /^(# AGENTS\.md instructions|<environment_context>|<user_instructions>|<skill>|<turn_aborted>|Context handoff \(|Delegated task node:|\[T3 Code: this message came)/.test(
      text,
    )
  ) {
    return "";
  }
  return compact(text.replace(/^\[T3 Code: the agent in T3 thread [^\]]*\]/, "").split("<t3_context")[0], 280);
}

async function project(cwd: string, remote: string) {
  if (remote)
    return (
      basename(remote)
        .split(":")
        .at(-1)
        ?.replace(/\.git$/, "") || "(unknown)"
    );
  for (let path = cwd; path && dirname(path) !== path; path = dirname(path)) {
    const marker = join(path, ".git");
    try {
      const info = await stat(marker);
      if (info.isDirectory()) return basename(path);
      const text = await Bun.file(marker).text();
      if (text.startsWith("gitdir: ")) {
        const target = resolve(path, text.trim().slice(8));
        if (basename(dirname(target)) === "worktrees") return basename(dirname(dirname(dirname(target))));
      }
      return basename(path);
    } catch (error) {
      if (object(error).code !== "ENOENT" && object(error).code !== "ENOTDIR") throw error;
    }
  }
  const repo = cwd.match(/\/repos\/([^/]+)/)?.[1];
  const name = repo || basename(cwd);
  return name || "(unknown)";
}

async function logs(path: string, start: number) {
  const files: { path: string; size: number }[] = [];
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true, recursive: true });
  } catch (error) {
    if (object(error).code === "ENOENT") return files;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".jsonl")) continue;
    const file = join(entry.parentPath, entry.name);
    const info = await stat(file);
    if (info.mtimeMs >= start) files.push({ path: file, size: info.size });
  }
  return files;
}

async function codexHomes() {
  const roots = new Set([join(homedir(), ".codex")]);
  if (process.env.CODEX_HOME) roots.add(resolve(process.env.CODEX_HOME));
  if (process.platform !== "linux") return [...roots];
  const processes = await readdir("/proc");
  for (const pid of processes) {
    if (!/^\d+$/.test(pid)) continue;
    const directory = join("/proc", pid);
    try {
      if ((await readFile(join(directory, "comm"), "utf8")).trim() !== "codex") continue;
      const environment = await readFile(join(directory, "environ"), "utf8");
      const home = environment
        .split("\0")
        .find((entry) => entry.startsWith("CODEX_HOME="))
        ?.slice(11);
      if (home?.startsWith("/")) roots.add(home);
    } catch {
      // Processes can exit during enumeration or belong to another user.
    }
  }
  return [...roots];
}

export async function scan(start: number, end: number): Promise<IScan> {
  const roots = await codexHomes();
  const files = (
    await Promise.all(
      roots.flatMap((root) => [logs(join(root, "sessions"), start), logs(join(root, "archived_sessions"), start)]),
    )
  )
    .flat()
    .sort((left, right) => right.size - left.size || left.path.localeCompare(right.path));
  const result: IScan = { rows: [], files: files.length, roots, diagnostics: {} };
  const events = new Set<string>();
  const projects = new Map<string, Promise<string>>();
  const warn = (key: string) => {
    result.diagnostics[key] = (result.diagnostics[key] ?? 0) + 1;
  };

  for (const file of files) {
    let session = basename(file.path, ".jsonl");
    let origin = 0;
    let initial = "";
    let cwd = "";
    let remote = "";
    let parent = "";
    let model = "(unknown)";
    let turn = "";
    let previous: number[] | undefined;
    let objective = "";
    let reported = { turn: "", usage: "" };
    const prompts = new Map<string, string>();
    const completions = new Map<string, string>();
    const rows: IRow[] = [];

    if (file.size === 0) continue;
    const stream = createReadStream(file.path, { encoding: "utf8", end: file.size - 1 });
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
      let entry: RecordValue;
      try {
        entry = object(JSON.parse(line));
      } catch {
        warn("malformed_lines");
        continue;
      }
      const type = entry.type;
      const fields = object(entry.payload);
      const kind = fields.type;
      const timestamp = Date.parse(string(entry.timestamp));
      const rootTurn = string(fields.root_turn_id) || string(fields.turn_id);
      if (type === "session_meta" && !origin) {
        origin = timestamp;
        session = string(fields.id) || string(fields.session_id) || session;
        cwd = initial = string(fields.cwd);
        remote = string(object(fields.git).repository_url);
        parent = string(fields.parent_thread_id);
      }
      if (type === "turn_context" || kind === "task_started" || kind === "turn_started") turn = rootTurn || turn;
      if (type === "turn_context") {
        cwd = string(fields.cwd) || cwd;
        model = string(fields.model) || model;
      }
      if (type === "token_usage_record") {
        reported = { turn: rootTurn, usage: JSON.stringify(counters(fields.usage)) };
      }
      const item = object(fields.item);
      const message =
        kind === "item_completed" && item.type === "UserMessage"
          ? prompt(item.content)
          : type === "response_item" && fields.role === "user"
            ? prompt(fields.content)
            : kind === "user_message"
              ? prompt([{ text: fields.message }])
              : "";
      if (message && timestamp < end) {
        objective ||= message;
        if (!prompts.has(turn)) prompts.set(turn, message);
      }
      if (kind === "task_complete" && timestamp < end && fields.last_agent_message) {
        completions.set(rootTurn || turn, compact(string(fields.last_agent_message), 1200));
      }
      if (type !== "event_msg" || kind !== "token_count") continue;
      const info = object(fields.info);
      if (!record(info.last_token_usage)) continue;
      const last = usage(info.last_token_usage);
      const lastCounters = counters(info.last_token_usage);
      const lastKey = JSON.stringify(lastCounters);
      const current = counters(info.total_token_usage);
      const prior = previous;
      previous = current;
      const eventTurn = reported.turn && reported.usage === lastKey ? reported.turn : turn;
      reported = { turn: "", usage: "" };
      if (!(timestamp >= start && timestamp < end)) continue;
      if (prior?.every((value, index) => value === current[index])) {
        warn("repeat_snapshots");
        continue;
      }
      if (!last.total) {
        warn("empty_last");
        continue;
      }
      if (timestamp < origin) {
        warn("copied_history");
        continue;
      }
      const key = JSON.stringify([session, timestamp, current, lastKey]);
      if (events.has(key)) {
        warn("duplicate_file_events");
        continue;
      }
      events.add(key);
      if (prior && current.some((value, index) => value - prior[index] !== lastCounters[index])) {
        warn("delta_mismatches");
      }
      if (
        last.cachedInput + last.uncachedInput + last.reasoningOutput + last.otherOutput !== last.total ||
        last.uncachedInput < 0 ||
        last.otherOutput < 0
      )
        warn("token_field_mismatches");
      const repository = cwd === initial ? remote : "";
      const projectKey = JSON.stringify([cwd, repository]);
      if (!projects.has(projectKey)) projects.set(projectKey, project(cwd, repository));
      const name = (await projects.get(projectKey)) ?? "(unknown)";
      rows.push({
        ...last,
        project: name,
        session,
        parent,
        model,
        timestamp,
        turn: eventTurn,
        objective: "",
        prompt: "",
        completion: "",
      });
    }
    for (const row of rows) {
      row.objective = objective;
      row.prompt = prompts.get(row.turn) ?? "";
      row.completion = completions.get(row.turn) ?? "";
      result.rows.push(row);
    }
  }
  return result;
}

if (import.meta.main) {
  const [start, end] = Bun.argv.slice(2).map(Number);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new Error("Invalid scan window");
  console.log(JSON.stringify(await scan(start, end)));
}
