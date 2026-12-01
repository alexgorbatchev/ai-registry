import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

const HARNESSES = ["claude_code", "codex"] as const;

export type Harness = (typeof HARNESSES)[number];

/** Built-in question tools, matched by suffix: a host such as T3 Code may expose them under a proxied name. */
const QUESTION_TOOL = /(?:^|_)(?:AskUserQuestion|request_user_input(?:_async)?)$/;

/** How long one hook run may spend on Agent Pages, sign-in included, before it fails open. */
export const DEFAULT_TIMEOUT_MS = 2500;

/** Turn records older than this are deleted the next time a turn starts. */
const STATE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const HEADER_LIMIT = 200;
const MAX_LISTED_CARDS = 10;
const MAX_ANSWER_CHECKS = 5;
const MAX_UPDATE_SUBSCRIPTIONS = 5;
const MAX_PUBLISH_CHECKS = 10;

const RULE =
  "Agent Pages is the owner's work board: find work with the agent-pages tools (my_work, claim), post progress with note, finish with done or release, and ask the owner with ask, never in chat or with a built-in question tool.";

type Json = Record<string, unknown>;

export interface IGuardDependencies {
  env: Record<string, string | undefined>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => Date;
  /** Where each session's turn record is kept. */
  stateDir: string;
  timeoutMs: number;
  /** Names the repository a directory belongs to; null when it is not in one. */
  resolveRepository: (directory: string) => Promise<string | null>;
}

/** What the guard remembers about a session between hook runs. */
interface ITurnState {
  /** When the current turn began (its prompt was submitted), as an ISO time. */
  turnStartedAt?: string;
  /** The turn whose stop the guard already blocked once. */
  blockedTurnStartedAt?: string;
  /** Set when the turn's prompt came from a parent agent: subagents hold no cards, so their stops are not checked. */
  isSubagent?: boolean;
}

/** Agent Pages could not answer: unreachable, slow, signed out or failing. The guard then lets everything through. */
export class UnavailableError extends Error {}

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: Json, key: string): string | undefined {
  const field = value[key];
  return typeof field === "string" ? field : undefined;
}

/** A list response, sent either as a bare array or as `{ <key>: [...] }`. */
function records(value: unknown, key: string): Json[] {
  const list = isRecord(value) ? value[key] : value;
  return Array.isArray(list) ? list.filter(isRecord) : [];
}

export function parseHarness(value: string | undefined): Harness | undefined {
  return HARNESSES.find((harness) => harness === value);
}

export function isQuestionTool(name: unknown): boolean {
  return typeof name === "string" && QUESTION_TOOL.test(name);
}

/**
 * Whether a final message closes by asking something: its last line, after trailing Markdown emphasis, quotes and
 * brackets, ends with a question mark.
 */
export function endsWithQuestion(message: unknown): boolean {
  if (typeof message !== "string") return false;
  const lastLine = message.trimEnd().split("\n").at(-1) ?? "";
  return /[?？]$/.test(lastLine.replace(/[\s*_`'"’”)\]]+$/u, ""));
}

/** An Agent Pages client for one hook run: one sign-in and one deadline shared by every request. */
class AgentPagesConnection {
  private cookie: Promise<string | undefined> | undefined;

  constructor(
    private readonly baseUrl: string,
    private readonly headers: Record<string, string>,
    private readonly dependencies: IGuardDependencies,
    private readonly signal: AbortSignal,
  ) {}

  async json(path: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
    const headers = new Headers(this.headers);
    const cookie = await this.getCookie();
    if (cookie) headers.set("cookie", cookie);
    if (init.body !== undefined) headers.set("content-type", "application/json");
    let response: Response;
    try {
      response = await this.dependencies.fetch(`${this.baseUrl}${path}`, {
        method: init.method ?? "GET",
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        redirect: "manual",
        signal: this.signal,
      });
    } catch (error) {
      throw this.unavailable(error);
    }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new UnavailableError("its sign-in was refused");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new UnavailableError(`HTTP ${response.status} from ${path.split("?")[0]}`);
    }
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  private unavailable(error: unknown): UnavailableError {
    if (this.signal.aborted) return new UnavailableError(`no answer within ${this.dependencies.timeoutMs} ms`);
    return new UnavailableError(error instanceof Error ? error.message : String(error));
  }

  private getCookie(): Promise<string | undefined> {
    this.cookie ??= this.readCookie();
    return this.cookie;
  }

  private async readCookie(): Promise<string | undefined> {
    const { env } = this.dependencies;
    const cookie = env.AGENT_PAGES_COOKIE?.trim();
    if (cookie) return cookie;
    const command = await resolveCookieCommand(env, this.baseUrl);
    if (!command) return undefined;
    try {
      const child = Bun.spawn(command, { stdout: "pipe", stderr: "pipe", signal: this.signal, env: { ...env } });
      const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
      if (code !== 0 || !output.trim()) throw new UnavailableError(`its sign-in command failed (exit ${code})`);
      return output.trim();
    } catch (error) {
      throw error instanceof UnavailableError ? error : this.unavailable(error);
    }
  }
}

/**
 * The command that prints a sign-in cookie: `AGENT_PAGES_COOKIE_COMMAND`, else the installed `homelab-access` skill
 * for an HTTPS instance, else none.
 */
export async function resolveCookieCommand(
  env: Record<string, string | undefined>,
  baseUrl: string,
): Promise<string[] | undefined> {
  const configured = env.AGENT_PAGES_COOKIE_COMMAND?.trim();
  if (configured) return ["sh", "-c", configured];
  if (!baseUrl.startsWith("https://")) return undefined;
  const script = await findSkillScript(env, "homelab-access", "homelab-access.ts");
  return script ? [process.execPath, script, "cookie", baseUrl] : undefined;
}

/** An installed skill's bundled script, from the Claude Code skills folder or the shared agent skills folder. */
async function findSkillScript(
  env: Record<string, string | undefined>,
  skill: string,
  file: string,
): Promise<string | undefined> {
  const home = env.HOME || homedir();
  const skillRoots = [join(env.CLAUDE_CONFIG_DIR || join(home, ".claude"), "skills"), join(home, ".agents", "skills")];
  for (const root of skillRoots) {
    const script = join(root, skill, "scripts", file);
    if (await Bun.file(script).exists()) return script;
  }
  return undefined;
}

/**
 * The Agent Pages instance: `AGENT_PAGES_URL`, else the default of the installed agent-pages tool server. Harness hosts
 * such as T3 Code start sessions without the login shell's environment, and the tool server still reaches its default
 * there, so the guard follows it; without either, there is no board and the guard stays inert.
 */
export async function resolveBaseUrl(env: Record<string, string | undefined>): Promise<string | undefined> {
  const configured = env.AGENT_PAGES_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const script = await findSkillScript(env, "agent-pages", "agent-pages.ts");
  if (!script) return undefined;
  try {
    // The tool server runs only as its own entry point, so importing it reads its exports without starting it.
    const toolServer: unknown = await import(script);
    const fallback = isRecord(toolServer) ? toolServer.DEFAULT_URL : undefined;
    return typeof fallback === "string" && /^https?:\/\//.test(fallback) ? fallback.replace(/\/+$/, "") : undefined;
  } catch {
    return undefined;
  }
}

async function gitOutput(directory: string, args: string[]): Promise<string | null> {
  try {
    const child = Bun.spawn(["git", "-C", directory, ...args], { stdout: "pipe", stderr: "ignore" });
    const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    return code === 0 && output.trim() ? output.trim() : null;
  } catch {
    return null;
  }
}

/**
 * The repository's name as the agent-pages tool server sends it: the `origin` remote's last path segment, else the
 * folder holding the shared Git directory, so a linked worktree names its repository.
 */
export async function resolveGitRepository(directory: string): Promise<string | null> {
  const remote = await gitOutput(directory, ["remote", "get-url", "origin"]);
  const fromRemote = remote
    ?.replace(/\/+$/, "")
    .replace(/\.git$/, "")
    .split(/[/:]/)
    .at(-1);
  if (fromRemote) return fromRemote;
  const common = await gitOutput(directory, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (!common) return null;
  return basename(common) === ".git" ? basename(dirname(common)) : basename(common).replace(/\.git$/, "");
}

function statePath(stateDir: string, sessionKey: string): string {
  return join(stateDir, `${createHash("sha256").update(sessionKey).digest("hex").slice(0, 32)}.json`);
}

async function readState(stateDir: string, sessionKey: string): Promise<ITurnState> {
  try {
    const value: unknown = JSON.parse(await readFile(statePath(stateDir, sessionKey), "utf8"));
    if (!isRecord(value)) return {};
    return {
      turnStartedAt: text(value, "turnStartedAt"),
      blockedTurnStartedAt: text(value, "blockedTurnStartedAt"),
      isSubagent: value.isSubagent === true,
    };
  } catch {
    return {};
  }
}

async function writeState(stateDir: string, sessionKey: string, state: ITurnState): Promise<void> {
  await mkdir(stateDir, { recursive: true });
  await writeFile(statePath(stateDir, sessionKey), JSON.stringify(state));
}

async function pruneState(stateDir: string, now: Date): Promise<void> {
  const names = await readdir(stateDir).catch(() => []);
  for (const name of names) {
    const path = join(stateDir, name);
    const info = await stat(path).catch(() => null);
    if (info && now.getTime() - info.mtimeMs > STATE_RETENTION_MS) await rm(path, { force: true });
  }
}

function describeCard(card: Json): string {
  return `"${text(card, "title") ?? "untitled"}" · card ${text(card, "id") ?? "?"}`;
}

function section(heading: string, lines: string[], total: number): string[] {
  if (!lines.length) return [];
  const more = total > lines.length ? [`- …and ${total - lines.length} more; my_work lists them all`] : [];
  return [heading, ...lines, ...more];
}

async function projectIdFor(connection: AgentPagesConnection, repository: string | null): Promise<string | undefined> {
  if (!repository) return undefined;
  const project = records(await connection.json("/api/projects"), "projects").find(
    (candidate) =>
      text(candidate, "title") === repository && candidate.kind !== "example" && candidate.isArchived !== true,
  );
  return project ? text(project, "id") : undefined;
}

async function sessionStartContext(
  connection: AgentPagesConnection,
  sessionKey: string,
  harness: Harness,
  repository: string | null,
): Promise<string> {
  const [owed, projectId] = await Promise.all([
    connection.json(`/api/sessions/${encodeURIComponent(sessionKey)}/owed`),
    projectIdFor(connection, repository),
  ]);
  const held = records(owed, "items");
  const queued = projectId
    ? records(
        await connection.json(
          `/api/items?project=${encodeURIComponent(projectId)}&state=queued&harness=${encodeURIComponent(harness)}`,
        ),
        "items",
      )
    : [];
  const answered: string[] = [];
  const withDecisions = queued.filter((card) => text(card, "decisionPageId")).slice(0, MAX_ANSWER_CHECKS);
  const pages = await Promise.all(
    withDecisions.map((card) =>
      connection.json(`/api/pages/${encodeURIComponent(text(card, "decisionPageId") ?? "")}`),
    ),
  );
  for (const [index, page] of pages.entries()) {
    const handBack = isRecord(page) ? page.handBack : undefined;
    const card = withDecisions[index];
    if (card && isRecord(handBack) && handBack.pickedUpAt === null) answered.push(`- ${describeCard(card)}`);
  }
  return [
    RULE,
    ...section(
      `Held by this session (${held.length}):`,
      held
        .slice(0, MAX_LISTED_CARDS)
        .map(
          (card) => `- ${describeCard(card)} · ${text(card, "state")}${card.isNoteOwed === true ? " · note owed" : ""}`,
        ),
      held.length,
    ),
    ...section(
      `Waiting for an agent in ${repository} (${queued.length}), first to take first:`,
      queued.slice(0, MAX_LISTED_CARDS).map((card) => `- ${describeCard(card)}`),
      queued.length,
    ),
    ...section(
      `Answers from the owner that no agent has received (${answered.length}); claim the card to act on one:`,
      answered,
      answered.length,
    ),
  ].join("\n");
}

function ownSubscriptions(value: unknown, sessionKey: string): Json[] {
  return records(value, "subscriptions").filter((subscription) => {
    const session = subscription.session;
    return (
      subscription.isExpired !== true &&
      isRecord(session) &&
      `${text(session, "harness")}:${text(session, "sessionId")}` === sessionKey
    );
  });
}

/** The owner's answers and comments this session has not received, acknowledged once they are in its context. */
async function unreadUpdates(connection: AgentPagesConnection, sessionKey: string): Promise<string> {
  const subscriptions = ownSubscriptions(await connection.json("/api/subscriptions"), sessionKey)
    .filter((subscription) => typeof subscription.pending === "number" && subscription.pending > 0)
    .slice(0, MAX_UPDATE_SUBSCRIPTIONS);
  const lines: string[] = [];
  for (const subscription of subscriptions) {
    const id = encodeURIComponent(text(subscription, "id") ?? "");
    const page = await connection.json(`/api/subscriptions/${id}/events?limit=20`);
    if (!isRecord(page) || typeof page.cursor !== "number") continue;
    // A webhook already started a turn for what it delivered, so only later events are new to this session.
    const webhook = subscription.webhook;
    const delivered = isRecord(webhook) && typeof webhook.deliveredSeq === "number" ? webhook.deliveredSeq : 0;
    const events = records(page, "events").filter((event) => typeof event.seq === "number" && event.seq > delivered);
    const label = text(subscription, "label") ?? "Agent Pages";
    for (const event of events) {
      const pageId = text(event, "pageId");
      lines.push(`- ${label}: ${text(event, "summary") ?? text(event, "type")}${pageId ? ` (page ${pageId})` : ""}`);
    }
    if (page.hasMore === true) lines.push(`- ${label}: more on Agent Pages; wait returns them`);
    await connection.json(`/api/subscriptions/${id}/ack`, { method: "POST", body: { cursor: page.cursor } });
  }
  return lines.length
    ? ["Agent Pages: the owner answered or commented since your last turn:", ...lines].join("\n")
    : "";
}

/** Whether this session published or revised a decision on a page it follows since the turn began. */
async function publishedSince(connection: AgentPagesConnection, sessionKey: string, since: Date): Promise<boolean> {
  const pageIds = [
    ...new Set(
      ownSubscriptions(await connection.json("/api/subscriptions"), sessionKey).flatMap((subscription) => {
        const filter = subscription.filter;
        const pageId = isRecord(filter) ? text(filter, "pageId") : undefined;
        return pageId ? [pageId] : [];
      }),
    ),
  ].slice(0, MAX_PUBLISH_CHECKS);
  const pages = await Promise.all(
    pageIds.map((pageId) =>
      connection.json(
        `/api/events?page=${encodeURIComponent(pageId)}&type=round.published,round.revised&actor=agent&limit=500`,
      ),
    ),
  );
  return pages.some((page) =>
    records(page, "events").some((event) => {
      const at = text(event, "at");
      return at !== undefined && Date.parse(at) >= since.getTime();
    }),
  );
}

function contextOutput(hookEventName: string, additionalContext: string): string {
  return additionalContext ? JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext } }) : "";
}

function unreachableLine(error: UnavailableError, consequence: string): string {
  return `Agent Pages could not be reached (${error.message}), so ${consequence}.`;
}

/** Run one hook event and return what the hook prints: the harness's JSON output, or nothing. */
export async function runGuard(harness: Harness, input: unknown, dependencies: IGuardDependencies): Promise<string> {
  if (!isRecord(input)) throw new Error("Hook input must be a JSON object");
  const sessionId = text(input, "session_id")?.trim();
  const event = text(input, "hook_event_name");
  if (!sessionId || sessionId.length > HEADER_LIMIT) return "";
  if (event === "PreToolUse" && !isQuestionTool(input.tool_name)) return "";
  // Without an instance there is no board to point at, so the guard stays out of the way.
  const baseUrl = await resolveBaseUrl(dependencies.env);
  if (!baseUrl) return "";
  const sessionKey = `${harness}:${sessionId}`;
  const cwd = text(input, "cwd");
  const repository = cwd ? await dependencies.resolveRepository(cwd) : null;
  const headers: Record<string, string> = { "x-agent-pages-actor": "agent", "x-agent-pages-session": sessionKey };
  if (repository && repository.length <= HEADER_LIMIT) headers["x-agent-pages-repository"] = repository;
  const thread = dependencies.env.T3CODE_THREAD_ID?.trim();
  if (thread && thread.length <= HEADER_LIMIT) headers["x-agent-pages-thread"] = thread;
  const connection = new AgentPagesConnection(
    baseUrl,
    headers,
    dependencies,
    AbortSignal.timeout(dependencies.timeoutMs),
  );
  const owedPath = `/api/sessions/${encodeURIComponent(sessionKey)}/owed`;

  try {
    switch (event) {
      case "SessionStart":
        return contextOutput(event, await sessionStartContext(connection, sessionKey, harness, repository));
      case "PreToolUse":
        // A question the owner cannot receive must not be blocked, so the tool is denied only while the board answers.
        await connection.json(owedPath);
        return JSON.stringify({
          hookSpecificOutput: {
            hookEventName: event,
            permissionDecision: "deny",
            permissionDecisionReason:
              "Blocked: the owner answers on Agent Pages, not in this session. Publish this as one decision, evidence first, with the agent-pages ask tool; it subscribes this session to the answer, which wait returns.",
          },
        });
      case "UserPromptSubmit": {
        const now = dependencies.now();
        const previous = await readState(dependencies.stateDir, sessionKey);
        await writeState(dependencies.stateDir, sessionKey, {
          ...previous,
          turnStartedAt: now.toISOString(),
          isSubagent: typeof input.agent_id === "string" && input.agent_id !== "",
        });
        await pruneState(dependencies.stateDir, now);
        return contextOutput(event, await unreadUpdates(connection, sessionKey));
      }
      case "Stop":
        return await checkStop(input, connection, dependencies, sessionKey, owedPath);
      default:
        return "";
    }
  } catch (error) {
    if (!(error instanceof UnavailableError)) throw error;
    if (event === "SessionStart")
      return contextOutput(event, `${RULE}\n${unreachableLine(error, "its work list was not loaded")}`);
    if (event === "PreToolUse")
      return contextOutput(event, unreachableLine(error, "the built-in question tool is allowed this time"));
    if (event === "UserPromptSubmit")
      return contextOutput(event, unreachableLine(error, "answers from the owner were not checked"));
    return JSON.stringify({ systemMessage: unreachableLine(error, "the end-of-turn check was skipped") });
  }
}

/** Keep the turn going once when the session owes a note on a card it holds, or ends on an unpublished question. */
async function checkStop(
  input: Json,
  connection: AgentPagesConnection,
  dependencies: IGuardDependencies,
  sessionKey: string,
  owedPath: string,
): Promise<string> {
  if (input.stop_hook_active === true) return "";
  const state = await readState(dependencies.stateDir, sessionKey);
  if (state.isSubagent) return "";
  const turnStartedAt = state.turnStartedAt;
  if (turnStartedAt !== undefined && state.blockedTurnStartedAt === turnStartedAt) return "";
  const owed = await connection.json(
    turnStartedAt ? `${owedPath}?since=${encodeURIComponent(turnStartedAt)}` : owedPath,
  );
  const reasons = records(owed, "items")
    .filter((card) => card.isNoteOwed === true)
    .map(
      (card) =>
        `You hold ${describeCard(card)} and posted no note on it this turn: post what changed and what is next with the agent-pages note tool, or finish it with done, or give it back with release.`,
    );
  if (
    turnStartedAt !== undefined &&
    endsWithQuestion(input.last_assistant_message) &&
    // When the check cannot finish, the question gets the benefit of the doubt and a note still owed keeps its block.
    (await publishedSince(connection, sessionKey, new Date(turnStartedAt)).catch((error: unknown) => {
      if (error instanceof UnavailableError) return true;
      throw error;
    })) === false
  ) {
    reasons.push(
      "Your last message asks something. If you are waiting for the owner, publish the question with the agent-pages ask tool; otherwise finish.",
    );
  }
  if (!reasons.length) return "";
  await writeState(dependencies.stateDir, sessionKey, { ...state, blockedTurnStartedAt: turnStartedAt });
  return JSON.stringify({ decision: "block", reason: reasons.join("\n") });
}

export function defaultStateDir(env: Record<string, string | undefined>): string {
  return join(env.XDG_STATE_HOME || join(env.HOME || homedir(), ".local", "state"), "agent-pages-guard");
}

if (import.meta.main) {
  try {
    const harness = parseHarness(process.argv[2]);
    if (!harness) throw new Error(`Usage: agentPagesGuard.ts <${HARNESSES.join("|")}>`);
    const output = await runGuard(harness, await Bun.stdin.json(), {
      env: process.env,
      fetch,
      now: () => new Date(),
      stateDir: defaultStateDir(process.env),
      timeoutMs: DEFAULT_TIMEOUT_MS,
      resolveRepository: resolveGitRepository,
    });
    if (output) console.log(output);
  } catch (error) {
    // Exit 1 is a non-blocking error in both harnesses: a broken guard must never stop the session.
    console.error(`agent-pages guard: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
