import { describe, expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { factory_testDirectory } from "./fixtures";
import {
  getDenyReason,
  isProtectedRuleFile,
  MAX_RULE_BYTES,
  parseApplyPatchHunks,
  parseHarness,
  runGuard,
} from "../hooks/guardRuleSize";

const SCRIPT_PATH = join(import.meta.dir, "../hooks/guardRuleSize.ts");

async function writeFixtureFile(rootDir: string, relativePath: string, content: string): Promise<string> {
  const filePath = join(rootDir, relativePath);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf8");
  return filePath;
}

async function spawnHook(args: string[], stdin: string): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const child = Bun.spawn(["bun", SCRIPT_PATH, ...args], {
    stdin: new Blob([stdin]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, exitCode };
}

describe("parseHarness and isProtectedRuleFile", () => {
  test("recognizes antigravity, claude_code, and codex", () => {
    expect([
      parseHarness("antigravity"),
      parseHarness("claude_code"),
      parseHarness("codex"),
      parseHarness("unknown"),
      parseHarness(undefined),
    ]).toEqual(["antigravity", "claude_code", "codex", undefined, undefined]);
  });

  test.each([
    "/repo/AGENTS.md",
    "/repo/packages/app/AGENTS.md",
    "/repo/GEMINI.md",
    "/repo/CLAUDE.md",
    "AGENTS.md",
    "/repo/.agents/rules/style.md",
    "/repo/.agent/rules/style.md",
    "/repo/_agents/rules/style.md",
    "/repo/_agent/rules/style.md",
    ".agents/rules/local.md",
    "C:\\repo\\.agents\\rules\\windows.md",
  ])("protects %s", (filePath) => {
    expect(isProtectedRuleFile(filePath)).toBe(true);
  });

  test.each([
    "",
    "/repo/README.md",
    "/repo/agents.md",
    "/repo/MY_AGENTS.md",
    "/repo/.agents/rules/nested/style.md",
    "/repo/.agents/rules/style.txt",
    "/repo/my.agents/rules/style.md",
    "/repo/.agents/skills/demo/SKILL.md",
  ])("ignores %s", (filePath) => {
    expect(isProtectedRuleFile(filePath)).toBe(false);
  });
});

describe("getDenyReason ratchet logic", () => {
  test("allows files at or below the 24,000-byte cap", () => {
    expect(getDenyReason({ filePath: "/repo/AGENTS.md", oldBytes: undefined, newBytes: MAX_RULE_BYTES })).toBeNull();
    expect(getDenyReason({ filePath: "/repo/AGENTS.md", oldBytes: 1000, newBytes: MAX_RULE_BYTES })).toBeNull();
    expect(getDenyReason({ filePath: "/repo/AGENTS.md", oldBytes: 30_000, newBytes: MAX_RULE_BYTES })).toBeNull();
  });

  test("allows shrinking an already-oversized file", () => {
    expect(getDenyReason({ filePath: "/repo/AGENTS.md", oldBytes: 30_000, newBytes: 29_999 })).toBeNull();
  });

  test("denies creating, crossing, keeping equal, or growing above the cap with actionable guidance", () => {
    const created = getDenyReason({ filePath: "/repo/AGENTS.md", oldBytes: undefined, newBytes: 24_001 });
    expect(created).toContain("0 -> 24001 bytes; cap 24,000 bytes");
    expect(created).toContain("nested AGENTS.md");
    expect(created).toContain("docs/internal/");
    expect(created).toContain("non-standing change dumps");

    const crossed = getDenyReason({ filePath: "/repo/CLAUDE.md", oldBytes: 20_000, newBytes: 24_001 });
    expect(crossed).toContain("20000 -> 24001 bytes; cap 24,000 bytes");

    const unchanged = getDenyReason({ filePath: "/repo/GEMINI.md", oldBytes: 25_000, newBytes: 25_000 });
    expect(unchanged).toContain("25000 -> 25000 bytes; cap 24,000 bytes; oversized rule files may only shrink");

    const grown = getDenyReason({ filePath: "/repo/AGENTS.md", oldBytes: 25_000, newBytes: 25_001 });
    expect(grown).toContain("25000 -> 25001 bytes; cap 24,000 bytes; oversized rule files may only shrink");
  });
});

describe("Antigravity write_file and edit_file", () => {
  test("enforces UTF-8 byte cap and ratchet on write_file including Append and relative paths", async () => {
    const dir = factory_testDirectory("ag-write");
    const allow = JSON.stringify({ decision: "allow" });

    // Multi-byte UTF-8: em-dash is 3 bytes each -> 8000 = 24,000 bytes (allow), 8001 = 24,003 bytes (deny)
    expect(
      await runGuard("antigravity", {
        cwd: dir,
        toolCall: { name: "write_file", args: { Path: "AGENTS.md", Content: "—".repeat(8_000) } },
      }),
    ).toBe(allow);

    const deniedUtf8 = JSON.parse(
      await runGuard("antigravity", {
        workspacePaths: [dir],
        toolCall: { name: "write_file", args: { Path: ".agents/rules/style.md", Content: "—".repeat(8_001) } },
      }),
    );
    expect(deniedUtf8.decision).toBe("deny");
    expect(deniedUtf8.reason).toContain("0 -> 24003 bytes; cap 24,000 bytes");

    // Append mode adds to existing file bytes
    const agentsPath = await writeFixtureFile(dir, "AGENTS.md", "a".repeat(23_990));
    expect(
      await runGuard("antigravity", {
        toolCall: { name: "write_file", args: { Path: agentsPath, Content: "b".repeat(10), Append: true } },
      }),
    ).toBe(allow);

    const deniedAppend = JSON.parse(
      await runGuard("antigravity", {
        toolCall: { name: "write_file", args: { Path: agentsPath, Content: "b".repeat(11), Append: true } },
      }),
    );
    expect(deniedAppend.decision).toBe("deny");
    expect(deniedAppend.reason).toContain("23990 -> 24001 bytes");

    // Append on non-existent file uses 0 + content bytes
    const deniedNewAppend = JSON.parse(
      await runGuard("antigravity", {
        cwd: dir,
        toolCall: { name: "write_file", args: { Path: "GEMINI.md", Content: "x".repeat(24_001), Append: true } },
      }),
    );
    expect(deniedNewAppend.decision).toBe("deny");
    expect(deniedNewAppend.reason).toContain("0 -> 24001 bytes");

    // Overwriting an already-oversized file with smaller content is allowed
    const oversizedPath = await writeFixtureFile(dir, "CLAUDE.md", "a".repeat(26_000));
    expect(
      await runGuard("antigravity", {
        toolCall: { name: "write_file", args: { Path: oversizedPath, Content: "a".repeat(25_000) } },
      }),
    ).toBe(allow);

    // Non-protected file over 24,000 bytes is always allowed
    expect(
      await runGuard("antigravity", {
        cwd: dir,
        toolCall: { name: "write_file", args: { Path: "README.md", Content: "x".repeat(50_000) } },
      }),
    ).toBe(allow);
  });

  test("simulates edit_file single Target/Replacement and multi Edits accurately", async () => {
    const dir = factory_testDirectory("ag-edit");
    const allow = JSON.stringify({ decision: "allow" });
    const agentsPath = await writeFixtureFile(dir, "AGENTS.md", `TOKEN ${"a".repeat(23_980)} TOKEN`);

    // Replaces ALL occurrences of Target (2 * 6 bytes = 12 bytes -> 2 * 10 = 20 bytes -> 23992 + 8 = 24000)
    expect(
      await runGuard("antigravity", {
        toolCall: {
          name: "edit_file",
          args: { Path: agentsPath, Target: "TOKEN", Replacement: "123456789" },
        },
      }),
    ).toBe(allow);

    // One byte longer per occurrence pushes over 24,000 (23992 + 10 = 24002)
    const deniedSingle = JSON.parse(
      await runGuard("antigravity", {
        toolCall: {
          name: "edit_file",
          args: { Path: agentsPath, Target: "TOKEN", Replacement: "1234567890" },
        },
      }),
    );
    expect(deniedSingle.decision).toBe("deny");
    expect(deniedSingle.reason).toContain("23992 -> 24002 bytes");

    // Special replacement characters ($& / $$) are treated literally
    expect(
      await runGuard("antigravity", {
        toolCall: {
          name: "edit_file",
          args: { Path: agentsPath, Target: "TOKEN", Replacement: "$&$$" },
        },
      }),
    ).toBe(allow);

    // Multi Edits applied simultaneously to an oversized file: shrinking allowed, growing denied
    const oversizedPath = await writeFixtureFile(dir, ".agent/rules/guide.md", `ALPHA ${"x".repeat(25_000)} BETA`);
    expect(
      await runGuard("antigravity", {
        toolCall: {
          name: "edit_file",
          args: {
            Path: oversizedPath,
            Edits: [
              { Target: "ALPHA", Replacement: "BETA" },
              { Target: "BETA", Replacement: "A" },
            ],
          },
        },
      }),
    ).toBe(allow);

    const deniedMulti = JSON.parse(
      await runGuard("antigravity", {
        toolCall: {
          name: "edit_file",
          args: {
            Path: oversizedPath,
            Edits: [
              { Target: "ALPHA", Replacement: "ALPHA_LONGER" },
              { Target: "BETA", Replacement: "BETA" },
            ],
          },
        },
      }),
    );
    expect(deniedMulti.decision).toBe("deny");
    expect(deniedMulti.reason).toContain("25011 -> 25018 bytes");
  });

  test("allows missing files, unmatched targets, overlapping edits, and malformed args so the tool reports its error", async () => {
    const dir = factory_testDirectory("ag-edge");
    const allow = JSON.stringify({ decision: "allow" });
    const agentsPath = await writeFixtureFile(dir, "AGENTS.md", "abcdef");

    const cases = [
      { toolCall: { name: "read_file", args: { Path: agentsPath } } },
      { toolCall: null },
      { toolCall: { name: "write_file", args: { Path: "" } } },
      { toolCall: { name: "write_file", args: { Path: agentsPath } } },
      {
        toolCall: { name: "edit_file", args: { Path: join(dir, "MISSING/AGENTS.md"), Target: "a", Replacement: "b" } },
      },
      { toolCall: { name: "edit_file", args: { Path: agentsPath, Target: "NOPE", Replacement: "x".repeat(30_000) } } },
      { toolCall: { name: "edit_file", args: { Path: agentsPath, Target: "", Replacement: "x" } } },
      { toolCall: { name: "edit_file", args: { Path: agentsPath, Edits: [] } } },
      { toolCall: { name: "edit_file", args: { Path: agentsPath, Edits: ["bad"] } } },
      { toolCall: { name: "edit_file", args: { Path: agentsPath, Edits: [{ Target: "", Replacement: "x" }] } } },
      {
        toolCall: {
          name: "edit_file",
          args: {
            Path: agentsPath,
            Edits: [
              { Target: "abc", Replacement: "x".repeat(30_000) },
              { Target: "bcd", Replacement: "y" },
            ],
          },
        },
      },
    ];

    for (const payload of cases) {
      expect(await runGuard("antigravity", payload)).toBe(allow);
    }
  });
});

describe("Claude Code Write, Edit, and MultiEdit", () => {
  test("enforces cap and ratchet on Write", async () => {
    const dir = factory_testDirectory("cc-write");

    expect(
      await runGuard("claude_code", {
        cwd: dir,
        tool_name: "Write",
        tool_input: { file_path: "CLAUDE.md", content: "x".repeat(24_000) },
      }),
    ).toBe("");

    const denied = JSON.parse(
      await runGuard("claude_code", {
        cwd: dir,
        tool_name: "Write",
        tool_input: { file_path: "_agents/rules/policy.md", content: "x".repeat(24_001) },
      }),
    );
    expect(denied).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining("0 -> 24001 bytes; cap 24,000 bytes"),
      },
    });

    const oversizedPath = await writeFixtureFile(dir, "AGENTS.md", "x".repeat(28_000));
    expect(
      await runGuard("claude_code", {
        tool_name: "Write",
        tool_input: { file_path: oversizedPath, content: "x".repeat(27_999) },
      }),
    ).toBe("");

    const deniedEqual = JSON.parse(
      await runGuard("claude_code", {
        tool_name: "Write",
        tool_input: { file_path: oversizedPath, content: "x".repeat(28_000) },
      }),
    );
    expect(deniedEqual.hookSpecificOutput.permissionDecision).toBe("deny");

    expect(
      await runGuard("claude_code", {
        cwd: dir,
        tool_name: "Write",
        tool_input: { file_path: "notes.md", content: "x".repeat(50_000) },
      }),
    ).toBe("");
  });

  test("simulates Edit with replace_all false and true", async () => {
    const dir = factory_testDirectory("cc-edit");
    const filePath = await writeFixtureFile(dir, "CLAUDE.md", `TAG ${"a".repeat(23_986)} TAG`); // 23994 bytes

    // First occurrence only: +6 bytes -> 24000 bytes (allow)
    expect(
      await runGuard("claude_code", {
        tool_name: "Edit",
        tool_input: { file_path: filePath, old_string: "TAG", new_string: "123456789" },
      }),
    ).toBe("");

    // replace_all: true replaces both occurrences: +12 bytes -> 24006 bytes (deny)
    const deniedAll = JSON.parse(
      await runGuard("claude_code", {
        tool_name: "Edit",
        tool_input: { file_path: filePath, old_string: "TAG", new_string: "123456789", replace_all: true },
      }),
    );
    expect(deniedAll.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(deniedAll.hookSpecificOutput.permissionDecisionReason).toContain("23994 -> 24006 bytes");
  });

  test("simulates MultiEdit sequentially including ratchet shrinking and growing", async () => {
    const dir = factory_testDirectory("cc-multiedit");
    const oversizedPath = await writeFixtureFile(dir, "_agent/rules/ops.md", `ONE ${"a".repeat(25_000)} TWO`);

    // Sequential edits: ONE -> THREE, then THREE -> X (net shrink: 25008 -> 25006 -> allow)
    expect(
      await runGuard("claude_code", {
        tool_name: "MultiEdit",
        tool_input: {
          file_path: oversizedPath,
          edits: [
            { old_string: "ONE", new_string: "THREE" },
            { old_string: "THREE", new_string: "X" },
          ],
        },
      }),
    ).toBe("");

    // Net growth on oversized file -> deny
    const deniedGrow = JSON.parse(
      await runGuard("claude_code", {
        tool_name: "MultiEdit",
        tool_input: {
          file_path: oversizedPath,
          edits: [
            { old_string: "ONE", new_string: "ONE_PLUS" },
            { old_string: "TWO", new_string: "TW", replace_all: true },
          ],
        },
      }),
    );
    expect(deniedGrow.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(deniedGrow.hookSpecificOutput.permissionDecisionReason).toContain("25008 -> 25012 bytes");
  });

  test("allows unmatched, missing, or malformed Claude Code tool calls", async () => {
    const dir = factory_testDirectory("cc-edge");
    const agentsPath = await writeFixtureFile(dir, "AGENTS.md", "hello");

    const cases = [
      { tool_name: "Bash", tool_input: { command: "ls" } },
      { tool_name: "Write", tool_input: null },
      { tool_name: "Write", tool_input: { file_path: "", content: "x" } },
      { tool_name: "Write", tool_input: { file_path: agentsPath } },
      {
        tool_name: "Edit",
        tool_input: { file_path: join(dir, "missing/AGENTS.md"), old_string: "a", new_string: "b" },
      },
      { tool_name: "Edit", tool_input: { file_path: agentsPath, old_string: "", new_string: "b" } },
      {
        tool_name: "Edit",
        tool_input: { file_path: agentsPath, old_string: "missing", new_string: "x".repeat(30_000) },
      },
      { tool_name: "MultiEdit", tool_input: { file_path: agentsPath, edits: [] } },
      { tool_name: "MultiEdit", tool_input: { file_path: agentsPath, edits: ["bad"] } },
      { tool_name: "MultiEdit", tool_input: { file_path: agentsPath, edits: [{ old_string: "", new_string: "x" }] } },
      {
        tool_name: "MultiEdit",
        tool_input: { file_path: agentsPath, edits: [{ old_string: "missing", new_string: "x".repeat(30_000) }] },
      },
    ];

    for (const payload of cases) {
      expect(await runGuard("claude_code", payload)).toBe("");
    }
  });
});

describe("Codex apply_patch", () => {
  test("enforces cap on Add File and ignores Delete File and non-rule files", async () => {
    const dir = factory_testDirectory("codex-add");

    expect(
      await runGuard("codex", {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: [
            "*** Begin Patch",
            "*** Environment ID: local",
            "*** Add File: AGENTS.md",
            `+${"a".repeat(23_999)}`,
            "*** End Patch",
          ].join("\n"),
        },
      }),
    ).toBe("");

    const deniedAdd = JSON.parse(
      await runGuard("codex", {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: ["*** Begin Patch", "*** Add File: AGENTS.md", `+${"a".repeat(24_000)}`, "*** End Patch"].join("\n"),
        },
      }),
    );
    expect(deniedAdd).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining("0 -> 24001 bytes; cap 24,000 bytes"),
      },
    });

    expect(
      await runGuard("codex", {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: [
            "*** Begin Patch",
            "*** Delete File: AGENTS.md",
            "*** Add File: README.md",
            `+${"x".repeat(50_000)}`,
            "*** End Patch",
          ].join("\n"),
        },
      }),
    ).toBe("");
  });

  test("enforces cap and ratchet on Update File, Move to, and multi-hunk patches", async () => {
    const dir = factory_testDirectory("codex-update");
    await writeFixtureFile(dir, "AGENTS.md", `${"a".repeat(23_990)}\n`); // 23991 bytes

    // +9 bytes -> 24000 bytes (allow)
    expect(
      await runGuard("codex", {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: [
            "*** Begin Patch",
            "*** Update File: AGENTS.md",
            "@@",
            "+12345678",
            "*** End of File",
            "*** End Patch",
          ].join("\n"),
        },
      }),
    ).toBe("");

    // +10 bytes -> 24001 bytes (deny)
    const deniedCross = JSON.parse(
      await runGuard("codex", {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: ["*** Begin Patch", "*** Update File: AGENTS.md", "@@", "+123456789", "*** End Patch"].join("\n"),
        },
      }),
    );
    expect(deniedCross.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(deniedCross.hookSpecificOutput.permissionDecisionReason).toContain("23991 -> 24001 bytes");

    // Oversized file without trailing newline: shrinking allowed, growing denied
    await writeFixtureFile(dir, "CLAUDE.md", `OLD_LONG_LINE\n${"b".repeat(25_000)}`);
    expect(
      await runGuard("codex", {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: [
            "*** Begin Patch",
            "*** Update File: CLAUDE.md",
            "@@",
            "-OLD_LONG_LINE",
            "+SHORT",
            "*** End Patch",
          ].join("\n"),
        },
      }),
    ).toBe("");

    const deniedOversizedGrow = JSON.parse(
      await runGuard("codex", {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: [
            "*** Begin Patch",
            "*** Update File: CLAUDE.md",
            "@@",
            "-OLD_LONG_LINE",
            "+MUCH_LONGER_REPLACEMENT_LINE",
            "*** End Patch",
          ].join("\n"),
        },
      }),
    );
    expect(deniedOversizedGrow.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(deniedOversizedGrow.hookSpecificOutput.permissionDecisionReason).toContain(
      "oversized rule files may only shrink",
    );

    // Move an oversized non-rule file to a new AGENTS.md -> denied
    await writeFixtureFile(dir, "notes.md", "z".repeat(24_500));
    const deniedMove = JSON.parse(
      await runGuard("codex", {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: ["*** Begin Patch", "*** Update File: notes.md", "*** Move to: sub/AGENTS.md", "*** End Patch"].join(
            "\n",
          ),
        },
      }),
    );
    expect(deniedMove.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(deniedMove.hookSpecificOutput.permissionDecisionReason).toContain("0 -> 24500 bytes");
  });

  test("handles malformed or non-apply_patch Codex inputs without blocking", async () => {
    const dir = factory_testDirectory("codex-edge");
    expect(parseApplyPatchHunks("not a patch")).toEqual([]);
    expect(parseApplyPatchHunks("*** Begin Patch\nstray line\n*** End Patch")).toEqual([]);

    const cases = [
      { cwd: dir, tool_name: "Bash", tool_input: { command: "ls" } },
      { cwd: dir, tool_name: "apply_patch", tool_input: null },
      { cwd: dir, tool_name: "apply_patch", tool_input: { command: "" } },
      {
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: ["*** Begin Patch", "*** Update File: missing/AGENTS.md", "@@", "+hello", "*** End Patch"].join(
            "\n",
          ),
        },
      },
    ];
    for (const payload of cases) {
      expect(await runGuard("codex", payload)).toBe("");
    }
  });
});

describe("process entrypoint and fail-open contract", () => {
  test("rejects non-object input in runGuard", async () => {
    await expect(runGuard("antigravity", null)).rejects.toThrow("Hook input must be a JSON object");
    await expect(runGuard("claude_code", ["not", "object"])).rejects.toThrow("Hook input must be a JSON object");
  });

  test("Antigravity always emits valid JSON and exits 0, including on errors", async () => {
    const dir = factory_testDirectory("proc-ag");

    const allowed = await spawnHook(
      ["antigravity"],
      JSON.stringify({ cwd: dir, toolCall: { name: "write_file", args: { Path: "AGENTS.md", Content: "ok" } } }),
    );
    expect([allowed.exitCode, JSON.parse(allowed.stdout), allowed.stderr]).toEqual([0, { decision: "allow" }, ""]);

    const denied = await spawnHook(
      ["antigravity"],
      JSON.stringify({
        cwd: dir,
        toolCall: { name: "write_file", args: { Path: "AGENTS.md", Content: "x".repeat(24_001) } },
      }),
    );
    expect(denied.exitCode).toBe(0);
    expect(JSON.parse(denied.stdout).decision).toBe("deny");

    const badJson = await spawnHook(["antigravity"], "not json");
    expect([badJson.exitCode, JSON.parse(badJson.stdout)]).toEqual([0, { decision: "allow" }]);
    expect(badJson.stderr).toContain("rule-size guard:");

    const nonObject = await spawnHook(["antigravity"], "null");
    expect([nonObject.exitCode, JSON.parse(nonObject.stdout)]).toEqual([0, { decision: "allow" }]);
    expect(nonObject.stderr).toContain("Hook input must be a JSON object");
  });

  test("Claude Code prints nothing on allow, JSON on deny, and exits 1 on errors", async () => {
    const dir = factory_testDirectory("proc-cc");

    const allowed = await spawnHook(
      ["claude_code"],
      JSON.stringify({ cwd: dir, tool_name: "Write", tool_input: { file_path: "CLAUDE.md", content: "ok" } }),
    );
    expect(allowed).toEqual({ stdout: "", stderr: "", exitCode: 0 });

    const denied = await spawnHook(
      ["claude_code"],
      JSON.stringify({
        cwd: dir,
        tool_name: "Write",
        tool_input: { file_path: "CLAUDE.md", content: "x".repeat(24_001) },
      }),
    );
    expect(denied.exitCode).toBe(0);
    expect(JSON.parse(denied.stdout).hookSpecificOutput.permissionDecision).toBe("deny");

    const badJson = await spawnHook(["claude_code"], "not json");
    expect([badJson.exitCode, badJson.stdout]).toEqual([1, ""]);
    expect(badJson.stderr).toContain("rule-size guard:");

    const badHarness = await spawnHook(["unknown"], "{}");
    expect([badHarness.exitCode, badHarness.stdout]).toEqual([1, ""]);
    expect(badHarness.stderr).toContain("Usage: guardRuleSize.ts <antigravity|claude_code|codex>");

    const codexDenied = await spawnHook(
      ["codex"],
      JSON.stringify({
        cwd: dir,
        tool_name: "apply_patch",
        tool_input: {
          command: ["*** Begin Patch", "*** Add File: AGENTS.md", `+${"x".repeat(24_000)}`, "*** End Patch"].join("\n"),
        },
      }),
    );
    expect(codexDenied.exitCode).toBe(0);
    expect(JSON.parse(codexDenied.stdout).hookSpecificOutput.permissionDecision).toBe("deny");
  });
});
