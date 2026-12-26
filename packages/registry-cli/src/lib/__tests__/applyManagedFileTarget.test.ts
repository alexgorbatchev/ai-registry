import { factory_testRoot } from "./fixtures";
import { afterAll, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "fs/promises";
import { dirname, join } from "path";

import { applyManagedFileTarget } from "../applyManagedFileTarget";

const TEST_ROOT = factory_testRoot("apply-managed-file-target-tests");
const createdDirectories: string[] = [];

async function createTestDirectory(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true });
  const testDir = await mkdtemp(join(TEST_ROOT, "case-"));
  createdDirectories.push(testDir);
  return testDir;
}

async function writeTestFile(rootDir: string, relativePath: string, content: string): Promise<string> {
  const filePath = join(rootDir, relativePath);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf-8");
  return filePath;
}

afterAll(async () => {
  for (const createdDirectory of createdDirectories) {
    await rm(createdDirectory, { recursive: true, force: true });
  }
});

describe("applyManagedFileTarget", () => {
  it("skips when the generated source file does not exist", async () => {
    const root = await createTestDirectory();
    const result = await applyManagedFileTarget({
      kind: "managed-file",
      sourcePath: join(root, "missing.toml"),
      targetPath: join(root, "etc/codex/requirements.toml"),
      description: "Codex managed requirements",
    });
    expect(result).toEqual({ action: "skipped" });
  });

  it("installs directly when root is not required and reuses identical content", async () => {
    const root = await createTestDirectory();
    const sourcePath = await writeTestFile(root, "output/codex/requirements.toml", "[hooks]\n");
    const targetPath = join(root, "etc", "codex", "requirements.toml");
    const target = {
      kind: "managed-file" as const,
      sourcePath,
      targetPath,
      description: "Codex managed requirements",
      requiresRoot: false,
    };

    expect(await applyManagedFileTarget(target)).toEqual({ action: "installed" });
    expect(await readFile(targetPath, "utf-8")).toBe("[hooks]\n");
    expect((await stat(targetPath)).mode & 0o777).toBe(0o644);
    expect(await applyManagedFileTarget(target)).toEqual({ action: "unchanged" });
  });

  it("writes directly when already running as root", async () => {
    const root = await createTestDirectory();
    const sourcePath = await writeTestFile(root, "output/codex/requirements.toml", "[[hooks.PreToolUse]]\n");
    const targetPath = join(root, "etc", "codex", "requirements.toml");

    const result = await applyManagedFileTarget(
      {
        kind: "managed-file",
        sourcePath,
        targetPath,
        description: "Codex managed requirements",
        requiresRoot: true,
      },
      { isRoot: true },
    );
    expect(result).toEqual({ action: "installed" });
    expect(await readFile(targetPath, "utf-8")).toBe("[[hooks.PreToolUse]]\n");
  });

  it("uses noninteractive sudo when root ownership is required", async () => {
    const root = await createTestDirectory();
    const sourcePath = await writeTestFile(root, "output/codex/requirements.toml", "[[hooks.PreToolUse]]\n");
    const targetPath = join(root, "etc", "codex", "requirements.toml");
    const commands: string[][] = [];

    const result = await applyManagedFileTarget(
      {
        kind: "managed-file",
        sourcePath,
        targetPath,
        description: "Codex managed requirements",
        requiresRoot: true,
      },
      {
        isRoot: false,
        runCommand: async (cmd) => {
          commands.push(cmd);
          return 0;
        },
      },
    );

    expect(result).toEqual({ action: "installed" });
    expect(commands).toEqual([
      ["sudo", "-n", "install", "-d", "-m", "755", join(root, "etc", "codex")],
      ["sudo", "-n", "install", "-m", "644", sourcePath, targetPath],
    ]);
  });

  it("returns a manual sudo command when noninteractive sudo fails on directory creation or install", async () => {
    const root = await createTestDirectory();
    const sourcePath = await writeTestFile(root, "output/codex/requirements.toml", "[[hooks.PreToolUse]]\n");
    const targetPath = join(root, "dir's", "requirements.toml");
    const target = {
      kind: "managed-file" as const,
      sourcePath,
      targetPath,
      description: "Codex managed requirements",
      requiresRoot: true,
    };

    const mkdirFailed = await applyManagedFileTarget(target, {
      isRoot: false,
      runCommand: async () => 1,
    });
    expect(mkdirFailed).toEqual({
      action: "needs_sudo",
      command: `sudo install -d -m 755 '${join(root, "dir'\\''s")}' && sudo install -m 644 '${sourcePath}' '${join(root, "dir'\\''s", "requirements.toml")}'`,
    });

    let calls = 0;
    const installFailed = await applyManagedFileTarget(target, {
      isRoot: false,
      runCommand: async () => {
        calls += 1;
        return calls === 1 ? 0 : 1;
      },
    });
    expect(installFailed.action).toBe("needs_sudo");
  });
});
