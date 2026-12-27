import { join, resolve } from "path";

/** Hook files bootstrap writes into the Codex home; hooks from plugins or projects are approved where they come from. */
const REGISTRY_HOOK_FILES = ["config.toml", "hooks.json"];

const UNAPPROVED_STATUSES = new Set(["untrusted", "modified"]);

const DEFAULT_TIMEOUT_MS = 15_000;

const MAX_COMMAND_LENGTH = 100;

export type IListUnapprovedHooksOptions = {
  codexHome: string;
  /** The Codex app server, spoken to over stdio JSON-RPC. */
  command?: string[];
  timeoutMs?: number;
};

type IHookEntry = {
  eventName: string;
  trustStatus: string;
  sourcePath: string;
  command: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readHooks(result: unknown): IHookEntry[] {
  const data = isRecord(result) && Array.isArray(result.data) ? result.data : [];
  const hooks: IHookEntry[] = [];
  for (const entry of data) {
    if (!isRecord(entry) || !Array.isArray(entry.hooks)) continue;
    for (const hook of entry.hooks) {
      if (!isRecord(hook)) continue;
      const { eventName, trustStatus, sourcePath, command } = hook;
      if (typeof eventName !== "string" || typeof trustStatus !== "string" || typeof sourcePath !== "string") continue;
      hooks.push({ eventName, trustStatus, sourcePath, command: typeof command === "string" ? command : "" });
    }
  }
  return hooks;
}

/** Ask the Codex app server for the hooks it would run and return its `hooks/list` result. */
async function requestHookList(command: string[], codexHome: string, timeoutMs: number): Promise<unknown> {
  const child = Bun.spawn(command, {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "ignore",
    env: { ...process.env, CODEX_HOME: codexHome },
  });
  let isTimedOut = false;
  const timer = setTimeout(() => {
    isTimedOut = true;
    child.kill();
  }, timeoutMs);
  try {
    const send = (message: unknown) => child.stdin.write(`${JSON.stringify(message)}\n`);
    try {
      send({
        id: 1,
        method: "initialize",
        params: { clientInfo: { name: "ai-registry-bootstrap", version: "1.0.0" } },
      });
      send({ method: "initialized" });
      send({ id: 2, method: "hooks/list", params: { cwds: [codexHome] } });
      await child.stdin.flush();
    } catch (error) {
      // A server that has already quit breaks the pipe. Its output ending without an answer reports that below.
      if (!isRecord(error) || error.code !== "EPIPE") throw error;
    }
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of child.stdout) {
      buffer += decoder.decode(chunk, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
        if (!line) continue;
        let message: unknown;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (!isRecord(message) || message.id !== 2) continue;
        if (isRecord(message.error)) throw new Error(String(message.error.message ?? "hooks/list failed"));
        return message.result;
      }
    }
    throw new Error(
      isTimedOut ? `no answer within ${timeoutMs / 1000} s` : "the Codex app server exited without answering",
    );
  } finally {
    clearTimeout(timer);
    child.kill();
  }
}

/**
 * Lines bootstrap prints about the registry's Codex hooks that Codex will not run until they are approved with `/hooks`:
 * none when every one is approved or Codex is not installed.
 */
export async function listUnapprovedHooks(options: IListUnapprovedHooksOptions): Promise<string[]> {
  const command = options.command ?? ["codex", "app-server"];
  if (!Bun.which(command[0] ?? "")) return [];
  const home = resolve(options.codexHome);
  let result: unknown;
  try {
    result = await requestHookList(command, home, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  } catch (error) {
    return [
      `⚠️ Could not check which Codex hooks are approved: ${error instanceof Error ? error.message : String(error)}`,
    ];
  }
  const registryFiles = new Set(REGISTRY_HOOK_FILES.map((name) => join(home, name)));
  const unapproved = readHooks(result).filter(
    (hook) => registryFiles.has(hook.sourcePath) && UNAPPROVED_STATUSES.has(hook.trustStatus),
  );
  if (!unapproved.length) return [];
  return [
    `⚠️ Codex runs ${unapproved.length === 1 ? "this hook" : `these ${unapproved.length} hooks`} only after you approve ${unapproved.length === 1 ? "it" : "them"} with /hooks in Codex:`,
    ...unapproved.map((hook) => {
      const command =
        hook.command.length > MAX_COMMAND_LENGTH ? `${hook.command.slice(0, MAX_COMMAND_LENGTH)}…` : hook.command;
      return `  - ${hook.eventName} (${hook.trustStatus}): ${command}`;
    }),
  ];
}
