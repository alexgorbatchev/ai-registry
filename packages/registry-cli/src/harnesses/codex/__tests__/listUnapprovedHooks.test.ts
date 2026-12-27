import { factory_testRoot } from "./fixtures";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import { join } from "path";

import { listUnapprovedHooks } from "../listUnapprovedHooks";

const TEST_ROOT = factory_testRoot("list-unapproved-hooks-tests");

let root: string;
let codexHome: string;

/**
 * A stand-in for `codex app-server`: it answers `hooks/list` with `reply` (a JSON-RPC message with id 2) after checking
 * the handshake, or, given `behavior`, exits early or hangs.
 */
async function fakeAppServer(reply: unknown, behavior: "answer" | "exit" | "hang" = "answer"): Promise<string[]> {
  const script = join(root, `app-server-${behavior}.ts`);
  await writeFile(
    script,
    `
const behavior = ${JSON.stringify(behavior)};
if (behavior === "exit") process.exit(0);
const lines = [];
const decoder = new TextDecoder();
let buffer = "";
for await (const chunk of Bun.stdin.stream()) {
  buffer += decoder.decode(chunk);
  let index;
  while ((index = buffer.indexOf("\\n")) !== -1) {
    const message = JSON.parse(buffer.slice(0, index));
    buffer = buffer.slice(index + 1);
    lines.push(message);
    if (message.method === "initialize") console.log(JSON.stringify({ id: 1, result: {} }));
    if (message.method === "hooks/list") {
      if (behavior === "hang") await new Promise(() => {});
      if (lines[1]?.method !== "initialized" || message.params.cwds[0] !== process.env.CODEX_HOME) process.exit(3);
      console.log("not json");
      console.log(JSON.stringify({ method: "notice", params: {} }));
      console.log(JSON.stringify(${JSON.stringify(reply)}));
    }
  }
}
`,
  );
  return [process.execPath, script];
}

function hook(fields: Record<string, unknown>): Record<string, unknown> {
  return {
    eventName: "stop",
    handlerType: "command",
    command: 'bun "$HOME/.claude/hooks/agentPagesGuard.ts" codex',
    trustStatus: "untrusted",
    sourcePath: join(codexHome, "config.toml"),
    ...fields,
  };
}

describe("listUnapprovedHooks", () => {
  beforeEach(async () => {
    await mkdir(TEST_ROOT, { recursive: true });
    root = await mkdtemp(join(TEST_ROOT, "case-"));
    codexHome = join(root, "codex-home");
    await mkdir(codexHome);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("names the registry's hooks Codex has not approved, leaving plugin hooks and approved ones out", async () => {
    const command = await fakeAppServer({
      id: 2,
      result: {
        data: [
          {
            cwd: codexHome,
            hooks: [
              hook({}),
              hook({
                eventName: "preToolUse",
                trustStatus: "modified",
                sourcePath: join(codexHome, "hooks.json"),
                command: `x${"y".repeat(120)}`,
              }),
              hook({ eventName: "sessionStart", trustStatus: "trusted" }),
              hook({ trustStatus: "untrusted", sourcePath: join(root, "plugin", "hooks.json") }),
              { eventName: "stop" },
              "not a hook",
            ],
          },
          { cwd: codexHome },
        ],
      },
    });

    expect(await listUnapprovedHooks({ codexHome, command })).toEqual([
      "⚠️ Codex runs these 2 hooks only after you approve them with /hooks in Codex:",
      '  - stop (untrusted): bun "$HOME/.claude/hooks/agentPagesGuard.ts" codex',
      `  - preToolUse (modified): x${"y".repeat(99)}…`,
    ]);
  });

  it("says one hook in the singular, and nothing when every hook is approved", async () => {
    const one = await fakeAppServer({ id: 2, result: { data: [{ hooks: [hook({})] }] } });
    expect((await listUnapprovedHooks({ codexHome, command: one }))[0]).toBe(
      "⚠️ Codex runs this hook only after you approve it with /hooks in Codex:",
    );
    const approved = await fakeAppServer({ id: 2, result: { data: [{ hooks: [hook({ trustStatus: "trusted" })] }] } });
    expect(await listUnapprovedHooks({ codexHome, command: approved })).toEqual([]);
    const empty = await fakeAppServer({ id: 2, result: null });
    expect(await listUnapprovedHooks({ codexHome, command: empty })).toEqual([]);
  });

  it("reports why it could not check instead of failing bootstrap", async () => {
    const refused = await fakeAppServer({ id: 2, error: { message: "unknown method" } });
    expect(await listUnapprovedHooks({ codexHome, command: refused })).toEqual([
      "⚠️ Could not check which Codex hooks are approved: unknown method",
    ]);
    const exited = await fakeAppServer(null, "exit");
    expect(await listUnapprovedHooks({ codexHome, command: exited })).toEqual([
      "⚠️ Could not check which Codex hooks are approved: the Codex app server exited without answering",
    ]);
    const hung = await fakeAppServer(null, "hang");
    expect(await listUnapprovedHooks({ codexHome, command: hung, timeoutMs: 200 })).toEqual([
      "⚠️ Could not check which Codex hooks are approved: no answer within 0.2 s",
    ]);
  });

  // A request larger than the pipe buffer is still being written when the server exits, so the write always fails.
  it("says the server exited when it quits while the request is being written", async () => {
    const longHome = join(codexHome, "a/".repeat(50_000));
    expect(await listUnapprovedHooks({ codexHome: longHome, command: ["true"] })).toEqual([
      "⚠️ Could not check which Codex hooks are approved: the Codex app server exited without answering",
    ]);
  });

  it("skips the check where Codex is not installed", async () => {
    expect(await listUnapprovedHooks({ codexHome, command: [join(root, "missing-codex")] })).toEqual([]);
  });
});
