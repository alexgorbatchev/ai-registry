import { expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { factory_testDirectory } from "./fixtures";
import { codexSubagentThreadId, readCodexT3Session, resolveT3Session, T3_CODEX_ORIGINATOR } from "../t3";

const T3 = { T3CODE_THREAD_ID: "ab49f601-7254", T3CODE_CLI_PATH: "/home/me/.t3/bin/t3" };

const CODEX_ID = "01a1b099-04c7-7140-be19-a858d1ed4cf4";

/** Write a Codex rollout that opens with `firstLine`, followed by a turn, and return hook input naming it. */
async function codexInput(firstLine: string): Promise<string> {
  const path = join(factory_testDirectory("t3-rollout"), "rollout.jsonl");
  await writeFile(path, `${firstLine}\n{"type":"turn_context","payload":{}}\n`);
  return JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "root", transcript_path: path });
}

function sessionMeta(payload: Record<string, unknown>): string {
  return JSON.stringify({ timestamp: "2026-11-09T00:00:00Z", type: "session_meta", payload });
}

test("takes a Claude session's thread from T3's environment, letting T3 resolve the caller", async () => {
  expect(await resolveT3Session("{}", T3)).toEqual({
    threadId: T3.T3CODE_THREAD_ID,
    toolThreadId: undefined,
    key: T3.T3CODE_THREAD_ID,
  });
});

test("finds a top-level Codex thread started by T3, whose id only T3 knows", async () => {
  const input = await codexInput(sessionMeta({ id: CODEX_ID, originator: T3_CODEX_ORIGINATOR, source: "vscode" }));
  expect(await resolveT3Session(input, {})).toEqual({
    threadId: undefined,
    toolThreadId: undefined,
    key: `codex:${CODEX_ID}`,
  });
});

test("names a native Codex subagent's own T3 thread so the rename does not reach its parent", async () => {
  const source = { subagent: { thread_spawn: { parent_thread_id: "root", agent_path: "/root/docs" } } };
  const input = await codexInput(sessionMeta({ id: CODEX_ID, originator: T3_CODEX_ORIGINATOR, source }));
  const threadId = `thread:provider:codex:native-thread:${CODEX_ID}`;
  expect(codexSubagentThreadId(CODEX_ID)).toBe(threadId);
  expect(await readCodexT3Session(input)).toEqual({ threadId, toolThreadId: threadId, key: threadId });
});

test("finds no T3 thread for Codex sessions T3 did not start or cannot mirror", async () => {
  const outsideT3 = await codexInput(sessionMeta({ id: CODEX_ID, originator: "codex-tui", source: "cli" }));
  expect(await resolveT3Session(outsideT3, {})).toBeUndefined();
  const review = await codexInput(
    sessionMeta({ id: CODEX_ID, originator: T3_CODEX_ORIGINATOR, source: { subagent: "review" } }),
  );
  expect(await readCodexT3Session(review)).toBeUndefined();
  expect(await readCodexT3Session(await codexInput(sessionMeta({ originator: T3_CODEX_ORIGINATOR })))).toBeUndefined();
  expect(await readCodexT3Session(await codexInput(sessionMeta({ id: CODEX_ID })))).toBeUndefined();
  expect(await readCodexT3Session(await codexInput('{"type":"turn_context","payload":{}}'))).toBeUndefined();
  expect(await readCodexT3Session(await codexInput('{"type":"session_meta"}'))).toBeUndefined();
  expect(await readCodexT3Session(await codexInput("not json"))).toBeUndefined();
});

test("finds no T3 thread without a readable rollout", async () => {
  expect(await resolveT3Session("{}", {})).toBeUndefined();
  expect(await readCodexT3Session("not json")).toBeUndefined();
  expect(await readCodexT3Session(JSON.stringify({ transcript_path: null }))).toBeUndefined();
  expect(await readCodexT3Session(JSON.stringify({ transcript_path: "/nonexistent/rollout.jsonl" }))).toBeUndefined();
  const empty = join(factory_testDirectory("t3-rollout"), "empty.jsonl");
  await writeFile(empty, "");
  expect(await readCodexT3Session(JSON.stringify({ transcript_path: empty }))).toBeUndefined();
});
