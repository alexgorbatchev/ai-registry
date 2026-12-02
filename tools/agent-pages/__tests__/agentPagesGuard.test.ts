import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, readdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  defaultStateDir,
  endsWithQuestion,
  type IGuardDependencies,
  isQuestionTool,
  lastTranscriptMessage,
  neutralOutput,
  parseHarness,
  resolveBaseUrl,
  resolveCookieCommand,
  resolveGitRepository,
  runGuard,
} from "../hooks/agentPagesGuard";
import { factory_testDirectory } from "./fixtures";

const HOOK = join(import.meta.dir, "..", "hooks", "agentPagesGuard.ts");
const SESSION = "11111111-2222-3333-4444-555555555555";
const SESSION_KEY = `claude_code:${SESSION}`;
const TURN_START = new Date("2026-12-01T10:00:00.000Z");

interface IRecordedRequest {
  method: string;
  path: string;
  headers: Headers;
  body: string;
}

type Handler = (request: Request, url: URL) => Response | Promise<Response>;

let routes: Map<string, Handler>;
let requests: IRecordedRequest[];
let server: ReturnType<typeof Bun.serve>;
let stateDir: string;
let now: Date;
let home: string;

function json(value: unknown): Response {
  return Response.json(value);
}

function route(path: string, handler: Handler): void {
  routes.set(path, handler);
}

function reply(path: string, value: unknown): void {
  routes.set(path, () => json(value));
}

function dependencies(env: Record<string, string | undefined> = {}, timeoutMs = 1000): IGuardDependencies {
  return {
    env: { HOME: home, AGENT_PAGES_URL: `${server.url.origin}/`, AGENT_PAGES_COOKIE: "session=abc", ...env },
    fetch,
    now: () => now,
    stateDir,
    timeoutMs,
    resolveRepository: async (directory) => (directory === "/work/repos/monorepo" ? "monorepo" : null),
  };
}

function input(event: string, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return { hook_event_name: event, session_id: SESSION, cwd: "/work/repos/monorepo", ...fields };
}

async function run(event: string, fields: Record<string, unknown> = {}, env: Record<string, string | undefined> = {}) {
  const output = await runGuard("claude_code", input(event, fields), dependencies(env));
  return output ? JSON.parse(output) : undefined;
}

function paths(): string[] {
  return requests.map((request) => `${request.method} ${request.path}`);
}

const OWED = `/api/sessions/${encodeURIComponent(SESSION_KEY)}/owed`;
const CODEX_OWED = `/api/sessions/${encodeURIComponent(`codex:${SESSION}`)}/owed`;

function subscription(fields: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "sub1",
    label: 'Answers on "Rollout"',
    filter: { pageId: "page1" },
    isExpired: false,
    pending: 0,
    webhook: null,
    session: { harness: "claude_code", sessionId: SESSION },
    ...fields,
  };
}

beforeEach(() => {
  routes = new Map();
  requests = [];
  now = TURN_START;
  stateDir = join(factory_testDirectory("agent-pages-guard"), "state");
  home = factory_testDirectory("agent-pages-guard-home");
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      requests.push({
        method: request.method,
        path: `${url.pathname}${url.search}`,
        headers: request.headers,
        body: await request.text(),
      });
      const handler = routes.get(url.pathname);
      return handler ? handler(request, url) : new Response("not found", { status: 404 });
    },
  });
});

afterEach(async () => {
  await server.stop(true);
});

test("accepts only the harnesses it has a session key for", () => {
  expect(parseHarness("claude_code")).toBe("claude_code");
  expect(parseHarness("codex")).toBe("codex");
  expect(parseHarness("antigravity")).toBe("antigravity");
  expect(parseHarness("claude")).toBeUndefined();
  expect(parseHarness(undefined)).toBeUndefined();
});

test("matches the built-in question tools by suffix, including proxied names", () => {
  expect(isQuestionTool("AskUserQuestion")).toBe(true);
  expect(isQuestionTool("mcp__host__taste_AskUserQuestion")).toBe(true);
  expect(isQuestionTool("request_user_input")).toBe(true);
  expect(isQuestionTool("request_user_input_async")).toBe(true);
  expect(isQuestionTool("mcp__agent-pages__ask")).toBe(false);
  expect(isQuestionTool("NotAskUserQuestion")).toBe(false);
  expect(isQuestionTool("Bash")).toBe(false);
  expect(isQuestionTool(undefined)).toBe(false);
});

test("recognizes a final message that closes on a question", () => {
  expect(endsWithQuestion("Done.\n\nShould I deploy it now?")).toBe(true);
  expect(endsWithQuestion("**Want me to keep going?**  \n")).toBe(true);
  expect(endsWithQuestion("Is it (the old one?)")).toBe(true);
  expect(endsWithQuestion("Why did it fail? The cache was stale.")).toBe(false);
  expect(endsWithQuestion("Deployed.")).toBe(false);
  expect(endsWithQuestion(undefined)).toBe(false);
});

test("stays out of the way without an instance, a session, or a question tool", async () => {
  const none = dependencies({ AGENT_PAGES_URL: undefined });
  expect(await runGuard("claude_code", input("PreToolUse", { tool_name: "AskUserQuestion" }), none)).toBe("");
  expect(await runGuard("claude_code", input("Stop", { session_id: "" }), dependencies())).toBe("");
  expect(await runGuard("claude_code", input("Stop", { session_id: "x".repeat(201) }), dependencies())).toBe("");
  expect(await run("PreToolUse", { tool_name: "Bash" })).toBeUndefined();
  expect(await run("SubagentStop")).toBeUndefined();
  expect(requests).toEqual([]);
  expect(runGuard("claude_code", "not an object", dependencies())).rejects.toThrow("JSON object");
});

test("denies the built-in question tool while Agent Pages answers, identifying the session", async () => {
  reply(OWED, { session: null, isOwing: false, items: [] });
  const output = await run(
    "PreToolUse",
    { tool_name: "mcp__host__taste_AskUserQuestion" },
    { T3CODE_THREAD_ID: "thread-1" },
  );
  expect(output.hookSpecificOutput.permissionDecision).toBe("deny");
  expect(output.hookSpecificOutput.permissionDecisionReason).toContain("agent-pages ask tool");
  const [request] = requests;
  expect(request?.headers.get("x-agent-pages-session")).toBe(SESSION_KEY);
  expect(request?.headers.get("x-agent-pages-repository")).toBe("monorepo");
  expect(request?.headers.get("x-agent-pages-thread")).toBe("thread-1");
  expect(request?.headers.get("x-agent-pages-actor")).toBe("agent");
  expect(request?.headers.get("cookie")).toBe("session=abc");
});

test("allows the question tool with one line of context when Agent Pages fails", async () => {
  route(OWED, () => new Response("down", { status: 502 }));
  const failing = await run("PreToolUse", { tool_name: "AskUserQuestion" });
  expect(failing.hookSpecificOutput.permissionDecision).toBeUndefined();
  expect(failing.hookSpecificOutput.additionalContext).toBe(
    `Agent Pages could not be reached (HTTP 502 from ${OWED}), so the built-in question tool is allowed this time.`,
  );

  route(OWED, () => new Response(null, { status: 302, headers: { location: "https://login.example/" } }));
  expect((await run("PreToolUse", { tool_name: "AskUserQuestion" })).hookSpecificOutput.additionalContext).toContain(
    "its sign-in was refused",
  );

  route(OWED, () => new Response("not json"));
  expect((await run("PreToolUse", { tool_name: "AskUserQuestion" })).hookSpecificOutput.additionalContext).toContain(
    "could not be reached",
  );
});

test("fails open when Agent Pages is slow or gone", async () => {
  route(OWED, async () => {
    await Bun.sleep(500);
    return json({ items: [] });
  });
  const slow = await runGuard(
    "claude_code",
    input("PreToolUse", { tool_name: "AskUserQuestion" }),
    dependencies({}, 50),
  );
  expect(JSON.parse(slow).hookSpecificOutput.additionalContext).toContain("no answer within 50 ms");

  const url = server.url.origin;
  await server.stop(true);
  const gone = await runGuard("claude_code", input("Stop"), {
    ...dependencies(),
    env: { AGENT_PAGES_URL: url, AGENT_PAGES_COOKIE: "a=b" },
  });
  expect(JSON.parse(gone).systemMessage).toStartWith("Agent Pages could not be reached (");
  expect(JSON.parse(gone).systemMessage).toEndWith("so the end-of-turn check was skipped.");
});

test("session start lists held cards, waiting cards and unreceived answers for the repository", async () => {
  reply(OWED, {
    items: [{ id: "c1", title: "Fix login", state: "in_progress", isNoteOwed: true }],
  });
  reply("/api/projects", [
    { id: "example", title: "monorepo", kind: "example" },
    { id: "p1", title: "monorepo", kind: null, isArchived: false },
  ]);
  route("/api/items", (_request, url) => {
    expect(url.searchParams.get("project")).toBe("p1");
    expect(url.searchParams.get("state")).toBe("queued");
    expect(url.searchParams.get("harness")).toBe("claude_code");
    return json({
      items: [
        { id: "c2", title: "Add export", decisionPageId: "d2" },
        { id: "c3", title: "Tidy docs", decisionPageId: "d3" },
        ...Array.from({ length: 10 }, (_, index) => ({ id: `q${index}`, title: `Queued ${index}` })),
      ],
    });
  });
  reply("/api/pages/d2", { handBack: { pickedUpAt: null } });
  reply("/api/pages/d3", { handBack: { pickedUpAt: "2026-12-01T09:00:00.000Z" } });
  const context: string = (await run("SessionStart", { source: "startup" })).hookSpecificOutput.additionalContext;
  expect(context).toContain("ask the owner one simple yes/no or pick-one question in chat");
  expect(context).toContain('Held by this session (1):\n- "Fix login" · card c1 · in_progress · note owed');
  expect(context).toContain('Waiting for an agent in monorepo (12), first to take first:\n- "Add export" · card c2');
  expect(context).toContain("- …and 2 more; my_work lists them all");
  expect(context).toContain(
    'Answers from the owner that no agent has received (1); claim the card to act on one:\n- "Add export" · card c2',
  );
  expect(context).toEndWith('claim the card to act on one:\n- "Add export" · card c2');
});

test("session start gives only the rule when there is no work, and says when the board is unreachable", async () => {
  reply(CODEX_OWED, { items: [] });
  reply("/api/projects", []);
  const output = await runGuard("codex", input("SessionStart", { cwd: "/elsewhere" }), dependencies());
  const context: string = JSON.parse(output).hookSpecificOutput.additionalContext;
  expect(context).not.toContain("\n");
  expect(paths()).toEqual(["GET /api/sessions/codex%3A11111111-2222-3333-4444-555555555555/owed"]);

  route(OWED, () => new Response("", { status: 503 }));
  const failing: string = (await run("SessionStart")).hookSpecificOutput.additionalContext;
  expect(failing).toEndWith("so its work list was not loaded.");
  expect(failing.split("\n")).toHaveLength(2);
});

test("prompt submit records the turn and delivers unreceived answers once, acknowledging them", async () => {
  reply("/api/subscriptions", [
    subscription({ id: "sub1", pending: 2, webhook: { deliveredSeq: 10 } }),
    subscription({ id: "quiet", pending: 0 }),
    subscription({ id: "expired", pending: 3, isExpired: true }),
    subscription({ id: "other", pending: 3, session: { harness: "codex", sessionId: SESSION } }),
  ]);
  reply("/api/subscriptions/sub1/events", {
    cursor: 12,
    hasMore: true,
    events: [
      { seq: 10, summary: "User answered Q1", pageId: "page1" },
      { seq: 12, summary: "User commented on Q1: looks good", pageId: "page1" },
    ],
  });
  reply("/api/subscriptions/sub1/ack", { ok: true });
  const context: string = (await run("UserPromptSubmit", { prompt: "go" })).hookSpecificOutput.additionalContext;
  expect(context).toBe(
    [
      "Agent Pages: the owner answered or commented since your last turn:",
      '- Answers on "Rollout": User commented on Q1: looks good (page page1)',
      '- Answers on "Rollout": more on Agent Pages; wait returns them',
    ].join("\n"),
  );
  const ack = requests.find((request) => request.path.endsWith("/ack"));
  expect(JSON.parse(ack?.body ?? "")).toEqual({ cursor: 12 });
  expect(paths()).not.toContain("GET /api/subscriptions/other/events?limit=20");

  reply("/api/subscriptions", [subscription({ pending: 0 })]);
  expect(await run("UserPromptSubmit")).toBeUndefined();
});

test("prompt submit prunes turn records older than a week", async () => {
  await mkdir(stateDir, { recursive: true });
  const old = join(stateDir, "old.json");
  await writeFile(old, "{}");
  const weekAgo = new Date(TURN_START.getTime() - 8 * 24 * 60 * 60 * 1000);
  await utimes(old, weekAgo, weekAgo);
  reply("/api/subscriptions", []);
  await run("UserPromptSubmit");
  expect(await readdir(stateDir)).toHaveLength(1);
  expect(await readdir(stateDir)).not.toContain("old.json");
});

test("prompt submit says when answers could not be checked", async () => {
  route("/api/subscriptions", () => new Response("", { status: 500 }));
  expect((await run("UserPromptSubmit")).hookSpecificOutput.additionalContext).toEndWith(
    "so answers from the owner were not checked.",
  );
});

test("stop keeps the turn going once while a held card owes a note", async () => {
  reply("/api/subscriptions", []);
  await run("UserPromptSubmit");
  route(OWED, (_request, url) => {
    expect(url.searchParams.get("since")).toBe(TURN_START.toISOString());
    return json({
      isOwing: true,
      items: [
        { id: "c1", title: "Fix login", isNoteOwed: true },
        { id: "c2", title: "Other", isNoteOwed: false },
      ],
    });
  });
  const output = await run("Stop", { last_assistant_message: "Done." });
  expect(output).toEqual({
    decision: "block",
    reason:
      'You hold "Fix login" · card c1 and posted no note on it this turn: post what changed and what is next with the agent-pages note tool, or finish it with done, or give it back with release.',
  });
  expect(await run("Stop", { last_assistant_message: "Done." })).toBeUndefined();
  expect(await run("Stop", { stop_hook_active: true })).toBeUndefined();

  now = new Date(TURN_START.getTime() + 60_000);
  await run("UserPromptSubmit");
  reply(OWED, { items: [{ id: "c1", title: "Fix login", isNoteOwed: true }] });
  expect((await run("Stop")).decision).toBe("block");
});

test("stop asks for a closing question to be published unless this turn published one", async () => {
  reply("/api/subscriptions", [subscription({ filter: { pageId: "page1" } }), subscription({ filter: {} })]);
  await run("UserPromptSubmit");
  reply(OWED, { items: [] });
  route("/api/events", (_request, url) => {
    expect(url.searchParams.get("page")).toBe("page1");
    expect(url.searchParams.get("type")).toBe("round.published,round.revised");
    expect(url.searchParams.get("actor")).toBe("agent");
    return json({ events: [{ seq: 1, at: "2026-12-01T09:59:00.000Z" }], cursor: 1, hasMore: false });
  });
  const question = { last_assistant_message: "Tests pass. Should I deploy?" };
  expect((await run("Stop", question)).reason).toBe(
    "Your last message asks something. If it needs visual evidence or holds several questions, publish it with the agent-pages ask tool; one simple question stays in chat, so finish.",
  );

  now = new Date(TURN_START.getTime() + 60_000);
  await run("UserPromptSubmit");
  reply("/api/events", { events: [{ seq: 2, at: now.toISOString() }], cursor: 2, hasMore: false });
  expect(await run("Stop", question)).toBeUndefined();
});

test("stop keeps a note block when the publish check fails, and skips what it cannot judge", async () => {
  reply("/api/subscriptions", []);
  reply(OWED, { items: [{ id: "c1", title: "Fix login", isNoteOwed: true }] });
  // Without a recorded turn start, only the note check runs, since the claim.
  const unstarted = await run("Stop", { last_assistant_message: "Ship it?" });
  expect(unstarted.reason).not.toContain("asks something");
  expect(requests.at(-1)?.path).toBe(OWED);

  await run("UserPromptSubmit");
  route("/api/subscriptions", () => new Response("", { status: 500 }));
  const output = await run("Stop", { last_assistant_message: "Ship it?" });
  expect(output.decision).toBe("block");
  expect(output.reason).not.toContain("asks something");
});

test("stop leaves subagent turns alone", async () => {
  reply("/api/subscriptions", []);
  await run("UserPromptSubmit", { agent_id: "worker-1" });
  reply(OWED, { items: [{ id: "c1", title: "Fix login", isNoteOwed: true }] });
  expect(await run("Stop", { last_assistant_message: "Which one?" })).toBeUndefined();
});

test("signs in with the cookie command, and fails open when it fails", async () => {
  route(OWED, (request) => json({ items: [], cookie: request.headers.get("cookie") }));
  const signedIn = await run(
    "PreToolUse",
    { tool_name: "AskUserQuestion" },
    { AGENT_PAGES_COOKIE: undefined, AGENT_PAGES_COOKIE_COMMAND: "printf 'tf=1\\n'" },
  );
  expect(signedIn.hookSpecificOutput.permissionDecision).toBe("deny");
  expect(requests.at(-1)?.headers.get("cookie")).toBe("tf=1");

  const failed = await run(
    "PreToolUse",
    { tool_name: "AskUserQuestion" },
    { AGENT_PAGES_COOKIE: undefined, AGENT_PAGES_COOKIE_COMMAND: "exit 3" },
  );
  expect(failed.hookSpecificOutput.additionalContext).toContain("its sign-in command failed (exit 3)");

  const unsigned = await run("PreToolUse", { tool_name: "AskUserQuestion" }, { AGENT_PAGES_COOKIE: undefined });
  expect(unsigned.hookSpecificOutput.permissionDecision).toBe("deny");
  expect(requests.at(-1)?.headers.get("cookie")).toBeNull();
});

test("finds the homelab-access skill for an HTTPS instance", async () => {
  const home = factory_testDirectory("agent-pages-guard-home");
  expect(await resolveCookieCommand({ HOME: home }, "https://pages.example")).toBeUndefined();
  expect(await resolveCookieCommand({ HOME: home }, "http://localhost:3000")).toBeUndefined();
  expect(await resolveCookieCommand({ AGENT_PAGES_COOKIE_COMMAND: "echo a" }, "https://x")).toEqual([
    "sh",
    "-c",
    "echo a",
  ]);
  const script = join(home, ".agents", "skills", "homelab-access", "scripts", "homelab-access.ts");
  await mkdir(join(script, ".."), { recursive: true });
  await writeFile(script, "");
  expect(await resolveCookieCommand({ HOME: home }, "https://pages.example")).toEqual([
    process.execPath,
    script,
    "cookie",
    "https://pages.example",
  ]);
});

test("names the repository from its origin remote, else its shared Git directory", async () => {
  const root = factory_testDirectory("agent-pages-guard-git");
  const git = (...args: string[]) =>
    Bun.spawnSync(["git", "-C", root, ...args], { stdout: "ignore", stderr: "ignore" });
  git("init", "-q");
  expect(await resolveGitRepository(root)).toBe(root.split("/").at(-1) ?? "");
  git("remote", "add", "origin", "git@github.com:owner/project.git");
  expect(await resolveGitRepository(root)).toBe("project");
  expect(await resolveGitRepository(join(root, "missing"))).toBeNull();
});

test("keeps turn records under the XDG state directory", () => {
  expect(defaultStateDir({ XDG_STATE_HOME: "/state", HOME: "/home/me" })).toBe("/state/agent-pages-guard");
  expect(defaultStateDir({ HOME: "/home/me" })).toBe("/home/me/.local/state/agent-pages-guard");
});

/** Install a stand-in agent-pages tool server under the test home whose default instance is `defaultUrl`. */
async function installToolServer(defaultUrl: string, root = join(home, ".claude", "skills")): Promise<string> {
  const script = join(root, "agent-pages", "scripts", "agent-pages.ts");
  await mkdir(join(script, ".."), { recursive: true });
  await writeFile(
    script,
    `export const DEFAULT_URL = ${JSON.stringify(defaultUrl)};\nif (import.meta.main) throw new Error("started");\n`,
  );
  return script;
}

test("falls back to the installed tool server's instance when the host passes no AGENT_PAGES_URL", async () => {
  expect(await resolveBaseUrl({ HOME: home })).toBeUndefined();
  expect(await resolveBaseUrl({ HOME: home, AGENT_PAGES_URL: " https://env.example/ " })).toBe("https://env.example");
  await installToolServer("https://pages.example/", join(home, ".agents", "skills"));
  expect(await resolveBaseUrl({ HOME: home })).toBe("https://pages.example");
  await installToolServer("not a url");
  expect(await resolveBaseUrl({ HOME: home })).toBeUndefined();
  const configDir = join(home, "claude-config");
  await installToolServer("http://pages.local:8080", join(configDir, "skills"));
  expect(await resolveBaseUrl({ HOME: home, CLAUDE_CONFIG_DIR: configDir })).toBe("http://pages.local:8080");
  // A module already imported is cached, so the broken tool server lives in a folder of its own.
  const brokenDir = join(home, "broken-config");
  const broken = await installToolServer("https://pages.example", join(brokenDir, "skills"));
  await writeFile(broken, "export const = ;");
  expect(await resolveBaseUrl({ HOME: home, CLAUDE_CONFIG_DIR: brokenDir })).toBeUndefined();
});

test("guards a session whose host passed no AGENT_PAGES_URL, as T3 Code starts them", async () => {
  reply(OWED, { items: [] });
  await installToolServer(server.url.origin);
  const output = await run(
    "PreToolUse",
    { tool_name: "mcp__host__taste_AskUserQuestion" },
    { AGENT_PAGES_URL: undefined },
  );
  expect(output.hookSpecificOutput.permissionDecision).toBe("deny");
  expect(requests.map((request) => request.path)).toEqual([OWED]);
});

async function runHook(args: string[], stdin: string, env: Record<string, string>) {
  const child = Bun.spawn(["bun", HOOK, ...args], {
    stdin: new Blob([stdin]),
    stdout: "pipe",
    stderr: "pipe",
    env: { PATH: process.env.PATH ?? "", HOME: home, ...env },
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, code };
}

test("runs as a hook command, exiting 1 rather than 2 on bad input so it never blocks", async () => {
  reply(CODEX_OWED, { items: [] });
  const denied = await runHook(["codex"], JSON.stringify({ ...input("PreToolUse"), tool_name: "request_user_input" }), {
    AGENT_PAGES_URL: server.url.origin,
    AGENT_PAGES_COOKIE: "a=b",
  });
  expect(denied.code).toBe(0);
  expect(JSON.parse(denied.stdout).hookSpecificOutput.permissionDecision).toBe("deny");

  const quiet = await runHook(["codex"], JSON.stringify(input("Stop")), {});
  expect(quiet).toEqual({ stdout: "", stderr: "", code: 0 });

  const usage = await runHook(["claude"], "{}", {});
  expect(usage.code).toBe(1);
  expect(usage.stderr).toContain("Usage: agentPagesGuard.ts <claude_code|codex|antigravity>");
});

const CONVERSATION = "ec33ebf9-0cba-4100-8142-c61503f6c587";
const AGY_KEY = `antigravity:${CONVERSATION}`;
const AGY_OWED = `/api/sessions/${encodeURIComponent(AGY_KEY)}/owed`;

/** One Antigravity transcript step, as CLI 1.5.21 writes them, one JSON object per line. */
function step(type: string, source: string, content?: string): string {
  return JSON.stringify({ step_index: 0, source, type, status: "DONE", content });
}

async function writeTranscript(lines: string[]): Promise<string> {
  const path = join(factory_testDirectory("agent-pages-guard-transcript"), "transcript_full.jsonl");
  await writeFile(path, `${lines.join("\n")}\n`);
  return path;
}

function agyInput(event: string, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hookEventName: event,
    conversationId: CONVERSATION,
    cwd: "/work/repos/monorepo",
    workspacePaths: ["/work/repos/monorepo"],
    transcriptPath: "/missing/transcript_full.jsonl",
    modelName: "model",
    lastUserInput: "go",
    ...fields,
  };
}

async function runAgy(
  event: string,
  fields: Record<string, unknown> = {},
  env: Record<string, string | undefined> = {},
) {
  return JSON.parse(await runGuard("antigravity", agyInput(event, fields), dependencies(env)));
}

test("antigravity: denies ask_question while Agent Pages answers, under the conversation's session key", async () => {
  reply(AGY_OWED, { items: [] });
  const output = await runAgy("PreToolUse", { toolCall: { id: "t1", name: "ask_question", args: {} }, stepIdx: 3 });
  expect(Object.keys(output)).toEqual(["decision", "reason"]);
  expect(output.decision).toBe("deny");
  expect(output.reason).toContain("with the agent-pages ask tool");
  expect(requests[0]?.headers.get("x-agent-pages-session")).toBe(AGY_KEY);
  expect(requests[0]?.headers.get("x-agent-pages-repository")).toBe("monorepo");
});

test("antigravity: every other tool, and a question the board cannot take, are allowed explicitly", async () => {
  // CLI 1.5.21 denies a tool on `{}`, so allowing must say so.
  expect(await runAgy("PreToolUse", { toolCall: { name: "run_command" } })).toEqual({ decision: "allow" });
  expect(await runAgy("PreToolUse", { toolCall: { name: "mcp_other_ask_question" } })).toEqual({ decision: "allow" });
  expect(await runAgy("PreToolUse")).toEqual({ decision: "allow" });
  expect(requests).toEqual([]);

  route(AGY_OWED, () => new Response("down", { status: 502 }));
  expect(await runAgy("PreToolUse", { toolCall: { name: "ask_question" } })).toEqual({
    decision: "allow",
    reason: `Agent Pages could not be reached (HTTP 502 from ${AGY_OWED}), so the built-in question tool is allowed this time.`,
  });
  const unconfigured = await runAgy(
    "PreToolUse",
    { toolCall: { name: "ask_question" } },
    { AGENT_PAGES_URL: undefined },
  );
  expect(unconfigured).toEqual({ decision: "allow" });
});

test("antigravity: session start injects the rule and the work list as a system message", async () => {
  reply(AGY_OWED, { items: [{ id: "c1", title: "Fix login", state: "in_progress" }] });
  reply("/api/projects", [{ id: "p1", title: "monorepo" }]);
  route("/api/items", (_request, url) => {
    expect(url.searchParams.get("harness")).toBe("antigravity");
    return json({ items: [] });
  });
  // An empty cwd (a conversation without a default directory) falls back to the first workspace.
  const output = await runAgy("SessionStart", { cwd: "" });
  const [injected] = output.injectSteps;
  expect(Object.keys(output)).toEqual(["injectSteps"]);
  expect(injected.systemMessage.systemMessage).toStartWith("Agent Pages is the owner's work board");
  expect(injected.systemMessage.systemMessage).toContain('Held by this session (1):\n- "Fix login" · card c1');
  expect(requests[0]?.headers.get("x-agent-pages-repository")).toBe("monorepo");

  expect(await runAgy("SessionStart", { cwd: "", workspacePaths: [] }, { AGENT_PAGES_URL: undefined })).toEqual({});
});

test("antigravity: the first model call of a turn starts it and delivers answers; later calls stay silent", async () => {
  reply("/api/subscriptions", [
    subscription({ id: "sub1", pending: 1, session: { harness: "antigravity", sessionId: CONVERSATION } }),
  ]);
  reply("/api/subscriptions/sub1/events", { cursor: 4, events: [{ seq: 4, summary: "User answered Q1" }] });
  reply("/api/subscriptions/sub1/ack", { ok: true });
  const first = await runAgy("PreInvocation", { invocationNum: 0, initialNumSteps: 1 });
  expect(first.injectSteps[0].systemMessage.systemMessage).toBe(
    'Agent Pages: the owner answered or commented since your last turn:\n- Answers on "Rollout": User answered Q1',
  );

  const before = requests.length;
  expect(await runAgy("PreInvocation", { invocationNum: 1, initialNumSteps: 4 })).toEqual({});
  expect(requests).toHaveLength(before);

  reply("/api/subscriptions", []);
  expect(await runAgy("PreInvocation", { invocationNum: 0 })).toEqual({});
});

test("antigravity: stop continues once for an owed note, then lets the continued turn end", async () => {
  reply("/api/subscriptions", []);
  await runAgy("PreInvocation", { invocationNum: 0 });
  route(AGY_OWED, (_request, url) => {
    expect(url.searchParams.get("since")).toBe(TURN_START.toISOString());
    return json({ items: [{ id: "c1", title: "Fix login", isNoteOwed: true }] });
  });
  const stop = { executionNum: 0, terminationReason: "NO_TOOL_CALL", fullyIdle: true, continuationActive: false };
  const output = await runAgy("Stop", stop);
  expect(output.decision).toBe("continue");
  expect(output.reason).toContain('You hold "Fix login" · card c1 and posted no note on it this turn');

  // CLI 1.5.21 leaves continuationActive false on a continued stop; executionNum counts the turn's stops.
  const before = requests.length;
  expect(await runAgy("Stop", { ...stop, executionNum: 1 })).toEqual({ decision: "" });
  expect(await runAgy("Stop", { ...stop, continuationActive: true })).toEqual({ decision: "" });
  expect(await runAgy("Stop", stop)).toEqual({ decision: "" });
  expect(requests).toHaveLength(before);

  // In a new turn, a continuation another stop hook asked for is left alone, as Claude Code's stop_hook_active is, and
  // so is a turn the agent did not finish.
  now = new Date(TURN_START.getTime() + 60_000);
  await runAgy("PreInvocation", { invocationNum: 0 });
  reply(AGY_OWED, { items: [{ id: "c1", title: "Fix login", isNoteOwed: true }] });
  const started = requests.length;
  expect(await runAgy("Stop", { ...stop, executionNum: 1 })).toEqual({ decision: "" });
  for (const terminationReason of ["USER_CANCELED", "ERROR", "MAX_INVOCATIONS"]) {
    expect(await runAgy("Stop", { ...stop, terminationReason })).toEqual({ decision: "" });
  }
  expect(requests).toHaveLength(started);
  expect((await runAgy("Stop", stop)).decision).toBe("continue");
});

test("antigravity: stop reads the final message from the transcript to catch a closing question", async () => {
  reply("/api/subscriptions", []);
  reply(AGY_OWED, { items: [] });
  await runAgy("PreInvocation", { invocationNum: 0 });
  const transcriptPath = await writeTranscript([
    step("USER_INPUT", "USER_EXPLICIT", "<USER_REQUEST>go</USER_REQUEST>"),
    step("PLANNER_RESPONSE", "MODEL", "Checking."),
    step("GENERIC", "MODEL", "ran a command"),
    step("PLANNER_RESPONSE", "MODEL", "Tests pass. Should I deploy?"),
  ]);
  const output = await runAgy("Stop", { executionNum: 0, terminationReason: "NO_TOOL_CALL", transcriptPath });
  expect(output).toEqual({
    decision: "continue",
    reason:
      "Your last message asks something. If it needs visual evidence or holds several questions, publish it with the agent-pages ask tool; one simple question stays in chat, so finish.",
  });

  const unreachable = await runGuard("antigravity", agyInput("Stop", { executionNum: 0 }), {
    ...dependencies(),
    env: { AGENT_PAGES_URL: "http://127.0.0.1:9", AGENT_PAGES_COOKIE: "a=b" },
  });
  expect(JSON.parse(unreachable)).toEqual({ decision: "" });
});

test("antigravity: the final message is the current turn's last model response", async () => {
  const env = { HOME: home };
  const answered = await writeTranscript([
    step("USER_INPUT", "USER_EXPLICIT", "first"),
    step("PLANNER_RESPONSE", "MODEL", "Earlier?"),
    "not json",
    step("SYSTEM_MESSAGE", "SYSTEM", "Stop hook blocked termination"),
    step("PLANNER_RESPONSE", "MODEL", "Done."),
  ]);
  expect(await lastTranscriptMessage(answered, env)).toBe("Done.");
  // A turn whose model has not answered yet must not borrow the previous turn's message.
  const unanswered = await writeTranscript([
    step("PLANNER_RESPONSE", "MODEL", "Earlier?"),
    step("USER_INPUT", "USER_EXPLICIT", "next"),
  ]);
  expect(await lastTranscriptMessage(unanswered, env)).toBeUndefined();
  expect(await lastTranscriptMessage(await writeTranscript([step("PLANNER_RESPONSE", "MODEL")]), env)).toBeUndefined();
  expect(await lastTranscriptMessage(await writeTranscript(["42"]), env)).toBeUndefined();
  expect(await lastTranscriptMessage(undefined, env)).toBeUndefined();
  expect(await lastTranscriptMessage("/missing/transcript.jsonl", env)).toBeUndefined();

  await mkdir(join(home, "brain"), { recursive: true });
  await writeFile(join(home, "brain", "t.jsonl"), step("PLANNER_RESPONSE", "MODEL", "From home?"));
  expect(await lastTranscriptMessage("~/brain/t.jsonl", env)).toBe("From home?");
});

test("antigravity: a guard that cannot run answers so the agent can go on", () => {
  expect(neutralOutput("claude_code", agyInput("PreToolUse"))).toBe("");
  expect(neutralOutput("antigravity", agyInput("PreToolUse"))).toBe('{"decision":"allow"}');
  expect(neutralOutput("antigravity", agyInput("Stop"))).toBe('{"decision":""}');
  expect(neutralOutput("antigravity", agyInput("PreInvocation"))).toBe("{}");
  expect(neutralOutput("antigravity", undefined)).toBe('{"decision":"allow"}');
});

test("antigravity: runs as a hook command and never exits nonzero, which would block the tool", async () => {
  reply(AGY_OWED, { items: [] });
  const env = { AGENT_PAGES_URL: server.url.origin, AGENT_PAGES_COOKIE: "a=b" };
  const denied = await runHook(
    ["antigravity"],
    JSON.stringify(agyInput("PreToolUse", { toolCall: { name: "ask_question" } })),
    env,
  );
  expect(denied.code).toBe(0);
  expect(JSON.parse(denied.stdout).decision).toBe("deny");

  const garbled = await runHook(["antigravity"], "not json", env);
  expect(garbled.code).toBe(0);
  expect(JSON.parse(garbled.stdout)).toEqual({ decision: "allow" });
  expect(garbled.stderr).toContain("agent-pages guard:");

  const notObject = await runHook(["antigravity"], JSON.stringify(["PreToolUse"]), env);
  expect(notObject).toMatchObject({ code: 0, stdout: '{"decision":"allow"}\n' });
});
