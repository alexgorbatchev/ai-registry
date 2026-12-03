import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import {
  createBashParser,
  findClaudePrompt,
  findCodexPrompt,
  isHarness,
  runPreToolUse,
} from "../hooks/guardApprovalPrompts";

const parser = await createBashParser();
const EMPTY_ENVIRONMENT = {};

function codexMessage(words: string): string {
  return (
    `Codex asks for approval before any rm with -f or --force (\`${words}\`), including inside trap, sudo, env and ` +
    "sh -c. Drop the flag: `rm -r -- <path>` removes a directory tree, and `[ ! -e <path> ] || rm -r -- <path>` " +
    "handles a path that may be missing. Make a read-only tree writable first with `chmod -R u+w -- <path>`."
  );
}

describe("Codex forced rm", () => {
  test.each([
    ["rm -f notes.txt", "rm -f notes.txt"],
    ["rm -rf -- .tmp/run", "rm -rf -- .tmp/run"],
    ["rm --force a b", "rm --force a b"],
    ["rm build -f", "rm build -f"],
    ['rm -rf "$dir"', "rm -rf"],
    ["git status && rm -fr dist", "rm -fr dist"],
    ["sudo rm -rf /tmp/example", "rm -rf /tmp/example"],
    ["env A=1 -i rm -f x", "rm -f x"],
    ["env -- rm -f x", "rm -f x"],
    ["trap 'rm -rf \"$tmp\"' EXIT", "rm -rf"],
    ["trap -- 'rm -f log' EXIT", "rm -f log"],
    ["bash -lc 'rm -f x'", "rm -f x"],
    ['echo "$(rm -f x)"', "rm -f x"],
    ["/bin/rm -f x", "/bin/rm -f x"],
    ["rm -r -f '/tmp/run dir'", "rm -r -f /tmp/run dir"],
    ["rm -r x; rm -f y", "rm -f y"],
    ["rm x && rm -f y", "rm -f y"],
    ["rm -f x 2>/dev/null || true", "rm -f x"],
    ["if [ -d x ]; then rm -rf x; fi", "rm -rf x"],
    ["for f in a b; do rm -f $f.log; done", "rm -f"],
    ["clean() { rm -f x; }; clean", "rm -f x"],
    ["(cd dist && rm -rf assets)", "rm -rf assets"],
  ])("blocks %s", (command, words) => {
    expect(findCodexPrompt(parser, command)).toBe(codexMessage(words));
  });

  test.each([
    "rm -r -- .tmp/run",
    "rm -- -f",
    "rm $flags file",
    "$tool -f file",
    "trap -p EXIT",
    "trap",
    "bash -lc 'rm -r x' extra",
    "bash -lc 'rm -f (' ",
    "rm -f x )",
    "git rm -f file",
  ])("passes %s", (command) => {
    expect(findCodexPrompt(parser, command)).toBeUndefined();
  });

  test("treats deeply nested wrappers as dangerous, as Codex does", () => {
    expect(findCodexPrompt(parser, `${"sudo ".repeat(9)}ls`)).toBe(codexMessage("sudo ls"));
  });
});

describe("Claude Code removal and parse checks", () => {
  test("blocks zsh parameter flags that bash cannot parse", () => {
    expect(findClaudePrompt(parser, 'files=(${(f)"$(git diff --name-only)"}); echo $files', EMPTY_ENVIRONMENT)).toBe(
      "Claude Code cannot parse zsh parameter flags such as `${(f)...}` and stops the command for approval. Write it " +
        "in syntax bash also reads: loop over lines with `while IFS= read -r line; do ...; done`, or put the logic in " +
        "a script file and run that.",
    );
  });

  test.each([
    ['sudo rm -rf -- "$(cat .tmp/dir)"', '"$(cat .tmp/dir)"'],
    ['rm -rf "$(dirname $ISO)"', '"$(dirname $ISO)"'],
    ['rm -r -f "$(cat .tmp/dir)"', '"$(cat .tmp/dir)"'],
    ["rm -f $(cat list.txt)", "$(cat list.txt)"],
    ["rm notes.txt $(ls *.tmp)", "$(ls *.tmp)"],
  ])("blocks %s, whose target comes from command output", (command, target) => {
    expect(findClaudePrompt(parser, command, EMPTY_ENVIRONMENT)).toBe(
      `Claude Code stops rm for approval when a target comes from command output (\`${target}\`). Resolve the ` +
        "paths first, then run rm with them written literally.",
    );
  });

  test.each([
    ["C=/tmp/x; rm -f $C/*.png", "$C/*.png", '"${C:?}"/*.png', "C"],
    ["rm -f ${OUT}/a-*", "${OUT}/a-*", '"${OUT:?}"/a-*', "OUT"],
    ['rm -f "$D"/*.json', '"$D"/*.json', '"${D:?}"/*.json', "D"],
    ['rm -f "$D/out"*.png', '"$D/out"*.png', '"${D:?}/out"*.png', "D"],
    ['rm -f "${D}/keep" "${D}"/*.json', '"${D}"/*.json', '"${D:?}"/*.json', "D"],
    ["env X=1 rm -- $S/*", "$S/*", '"${S:?}"/*', "S"],
    ["rm $C/*.png", "$C/*.png", '"${C:?}"/*.png', "C"],
    ["rm -f $C/*.png 2>/dev/null", "$C/*.png", '"${C:?}"/*.png', "C"],
    ["rm -f notes.txt $C/keep.txt $C/*.png", "$C/*.png", '"${C:?}"/*.png', "C"],
    ["rm -f a.txt; rm -f $C/*", "$C/*", '"${C:?}"/*', "C"],
    ["for d in a b; do rm -f $C/$d/*.png; done", "$C/$d/*.png", '"${C:?}"/$d/*.png', "C"],
    ["clean() { rm $C/*.log; }; clean", "$C/*.log", '"${C:?}"/*.log', "C"],
    ["for f in a b; do rm -f $C/*.png; done", "$C/*.png", '"${C:?}"/*.png', "C"],
    ["rm $C/*.png 2>/dev/null", "$C/*.png", '"${C:?}"/*.png', "C"],
  ])("blocks %s", (command, target, guarded, name) => {
    expect(findClaudePrompt(parser, command, EMPTY_ENVIRONMENT)).toBe(
      "Claude Code stops rm for approval when a globbed target starts with a variable that may be empty " +
        `(\`${target}\`). Write it as \`${guarded}\`, which stops the shell when $${name} is empty, or use a ` +
        "literal path.",
    );
  });

  test("asks for a literal path when the variable has no name", () => {
    expect(findClaudePrompt(parser, "rm -f $1/*.png", EMPTY_ENVIRONMENT)).toBe(
      "Claude Code stops rm for approval when a globbed target starts with a variable that may be empty " +
        "(`$1/*.png`). Use a literal path.",
    );
  });

  test.each([
    'rm -f "${C:?}"/*.png',
    "rm -rf $S",
    "rm -rf $S/build",
    'rm -f "$V"',
    "rm notes.txt 2>/dev/null",
    'rm -f "$C/*.png"',
    "rm -f .tmp/*.png",
    "echo '${(f)x}'",
    'grep -rn "a $(b" src',
    "echo $(rm x)",
  ])("passes %s", (command) => {
    expect(findClaudePrompt(parser, command, EMPTY_ENVIRONMENT)).toBeUndefined();
  });

  test("passes a variable the environment sets", () => {
    expect(findClaudePrompt(parser, "rm -f $HOME/*.png", { HOME: "/home/user" })).toBeUndefined();
  });
});

describe("runPreToolUse", () => {
  test("denies a command the harness would stop", () => {
    expect(JSON.parse(runPreToolUse({ tool_input: { command: "rm -f x" } }, "codex", parser, {}))).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `Blocked: ${codexMessage("rm -f x")}`,
      },
    });
  });

  test("checks each harness with its own rules", () => {
    expect(runPreToolUse({ tool_input: { command: "rm -f x" } }, "claude_code", parser, {})).toBe("");
    expect(runPreToolUse({ tool_input: { command: "rm -f $C/*" } }, "codex", parser, {})).not.toBe("");
  });

  test("rejects input without a command", () => {
    expect(() => runPreToolUse(null, "codex", parser, {})).toThrow("PreToolUse input must contain tool_input");
    expect(() => runPreToolUse({ tool_input: { file_path: "x" } }, "codex", parser, {})).toThrow(
      "PreToolUse input must contain a command",
    );
  });

  test("recognizes the supported harnesses", () => {
    expect([isHarness("claude_code"), isHarness("codex"), isHarness("pi"), isHarness(undefined)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});

test("blocks through the process contract and fails closed on invalid input", async () => {
  const script = join(import.meta.dir, "../hooks/guardApprovalPrompts.ts");
  const run = async (args: string[], stdin: string) => {
    const child = Bun.spawn(["bun", script, ...args], { stdin: new Blob([stdin]), stdout: "pipe", stderr: "pipe" });
    const [output, error, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    return { output, error, exitCode };
  };
  const payload = (command: string) => JSON.stringify({ tool_name: "Bash", tool_input: { command } });

  const denied = await run(["codex"], payload("rm -rf dist"));
  expect([denied.exitCode, JSON.parse(denied.output).hookSpecificOutput.permissionDecision]).toEqual([0, "deny"]);
  expect(await run(["claude_code"], payload("git status"))).toEqual({ output: "", error: "", exitCode: 0 });
  expect(await run(["pi"], payload("git status"))).toEqual({
    output: "",
    error: "Pass the harness as the first argument: claude_code or codex\n",
    exitCode: 2,
  });
  expect((await run(["codex"], "not json")).exitCode).toBe(2);
});
