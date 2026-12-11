import { mkdir } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { scan, decodeScan, type IRow } from "./scan";
import { renderReport } from "./renderReport";

const HELP = `Usage: bun report.ts --output DIR [--host HOST ...] [--since TIME] [--until TIME]

Read Codex session and archive logs. Repeat --host for SSH aliases or local.
Defaults to local only and 7 AM Pacific today through invocation time.
TIME must be ISO 8601 with a UTC offset or Z. Start is inclusive, end exclusive.
Choose a new output directory. Remote hosts require Bun and noninteractive SSH.
Outputs: projects.csv, sessions.csv, work-units.csv, task-families.csv, scan.json, report.html.
Exit 1 indicates invalid arguments, write failure, or a partial scan. Check scan.json for host errors.`;

const ZONE = "America/Los_Angeles";
const COLUMNS = ["cached_input", "uncached_input", "reasoning_output", "other_output", "total_tokens"];

function todayAtSeven(now: Date) {
  const date = now.toLocaleDateString("sv-SE", { timeZone: ZONE });
  const utc = new Date(`${date}T15:00:00Z`);
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, timeZoneName: "longOffset" })
    .formatToParts(utc)
    .find((part) => part.type === "timeZoneName")
    ?.value.replace("GMT", "");
  return Date.parse(`${date}T07:00:00${offset}`);
}

function parseTime(value: string) {
  return /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : Number.NaN;
}

async function collect(host: string, start: number, end: number) {
  if (host === "local") return scan(start, end);
  const process = Bun.spawn(
    ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", host, "bun", "run", "-", String(start), String(end)],
    { stdin: Bun.file(join(import.meta.dir, "scan.ts")), stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  if (code !== 0) throw new Error(stderr.trim() || `SSH scanner exited ${code}`);
  return decodeScan(JSON.parse(stdout));
}

type Group = Map<string, number[]>;

function add(group: Group, key: string[], row: IRow) {
  const encoded = JSON.stringify(key);
  const counts = group.get(encoded) ?? [0, 0, 0, 0, 0, 0];
  const amounts = [row.cachedInput, row.uncachedInput, row.reasoningOutput, row.otherOutput, row.total, 1];
  amounts.forEach((value, index) => {
    counts[index] += value;
  });
  group.set(encoded, counts);
}

function cell(value: unknown) {
  if (typeof value === "number") return String(value);
  const text = String(value);
  const safe = /^[\s]*[=+@-]|^[\t\r]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function rows(group: Group) {
  return [...group]
    .map(([key, counts]) => ({ fields: decodeKey(key), counts }))
    .sort((left, right) => left.fields[0].localeCompare(right.fields[0]) || right.counts[4] - left.counts[4]);
}

function decodeKey(key: string): string[] {
  return JSON.parse(key);
}

async function csv(directory: string, name: string, keys: string[], group: Group) {
  const header = [...keys, ...COLUMNS, "response_events"];
  const body = rows(group).map(({ fields, counts }) => [...fields, ...counts].map(cell).join(","));
  await Bun.write(join(directory, name + ".csv"), [header.join(","), ...body].join("\n") + "\n");
}

async function main() {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean", short: "h" },
      since: { type: "string" },
      until: { type: "string" },
      output: { type: "string" },
      host: { type: "string", multiple: true },
    },
  });
  if (values.help) {
    console.log(HELP);
    return;
  }
  const now = new Date();
  const start = values.since ? parseTime(values.since) : todayAtSeven(now);
  const end = values.until ? parseTime(values.until) : now.getTime();
  const hosts = values.host ?? ["local"];
  const output = values.output;
  if (
    !output ||
    !(start < end) ||
    new Set(hosts).size !== hosts.length ||
    hosts.some((host) => !/^[A-Za-z0-9][A-Za-z0-9_.@-]*$/.test(host))
  ) {
    throw new Error(
      "Use --output with a new directory, an increasing time window, and distinct SSH aliases. See --help.",
    );
  }
  await mkdir(output, { mode: 0o700 });
  const scans = await Promise.allSettled(hosts.map((host) => collect(host, start, end)));
  const failed: Record<string, string> = {};
  const diagnostics: Record<string, unknown> = {};
  const projects: Group = new Map();
  const sessions: Group = new Map();
  const work: Group = new Map();
  const families: Group = new Map();
  const seen = new Set<string>();
  for (const [index, result] of scans.entries()) {
    const host = hosts[index] === "local" ? hostname() : hosts[index];
    if (result.status === "rejected") {
      failed[hosts[index]] = String(result.reason);
      console.error(`${hosts[index]}: ${failed[hosts[index]]}`);
      continue;
    }
    const { rows: events, ...scanDetails } = result.value;
    diagnostics[host] = scanDetails;
    const bySession = new Map(events.map((row) => [JSON.stringify([row.project, row.session]), row]));
    for (const row of events) {
      const eventKey = JSON.stringify([
        row.session,
        row.timestamp,
        row.cachedInput,
        row.uncachedInput,
        row.reasoningOutput,
        row.otherOutput,
        row.total,
      ]);
      if (seen.has(eventKey)) continue;
      seen.add(eventKey);
      const hour = new Date(Math.floor(row.timestamp / 3600000) * 3600000).toISOString();
      const key = [row.project, host];
      add(projects, [...key, row.model, hour], row);
      add(sessions, [...key, row.session, row.parent, row.objective], row);
      add(work, [...key, row.session, row.turn, row.parent, row.objective, row.prompt, row.completion], row);
      let root = row;
      const visited = new Set([row.session]);
      while (root.parent && !visited.has(root.parent)) {
        const parent = bySession.get(JSON.stringify([row.project, root.parent]));
        if (!parent) break;
        root = parent;
        visited.add(root.session);
      }
      add(families, [...key, root.session, root.objective], row);
    }
  }

  const since = new Date(start).toISOString();
  const until = new Date(end).toISOString();
  await Promise.all([
    csv(output, "projects", ["project", "host", "model", "hour_start_utc"], projects),
    csv(output, "sessions", ["project", "host", "session", "parent_session", "session_objective"], sessions),
    csv(
      output,
      "work-units",
      [
        "project",
        "host",
        "session",
        "root_turn",
        "parent_session",
        "session_objective",
        "turn_prompt",
        "reported_completion",
      ],
      work,
    ),
    csv(output, "task-families", ["project", "host", "root_session", "objective"], families),
    Bun.write(join(output, "scan.json"), JSON.stringify({ since, until, failed, hosts: diagnostics }, null, 2)),
    Bun.write(
      join(output, "report.html"),
      renderReport(rows(families), start, end, Object.keys(failed), rows(projects)),
    ),
  ]);
  console.log(output);
  if (Object.keys(failed).length) process.exitCode = 1;
}

await main().catch((error: unknown) => {
  console.error(String(error));
  process.exitCode = 1;
});
