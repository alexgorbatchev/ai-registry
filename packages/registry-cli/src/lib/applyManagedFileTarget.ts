import { chmod, mkdir, readFile, writeFile } from "fs/promises";
import { existsSync } from "fs";
import { dirname } from "path";

import type { IBootstrapTarget } from "./harnessBuild";

type IManagedFileBootstrapTarget = Extract<IBootstrapTarget, { kind: "managed-file" }>;

export type IManagedFileApplyResult =
  | { action: "installed" }
  | { action: "unchanged" }
  | { action: "skipped" }
  | { action: "needs_sudo"; command: string };

export type ISudoCommandRunner = (cmd: string[]) => Promise<number>;

export type IApplyManagedFileOptions = {
  runCommand?: ISudoCommandRunner;
  isRoot?: boolean;
};

function quoteShellArg(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function buildManualInstallCommand(sourcePath: string, targetPath: string): string {
  const dir = dirname(targetPath);
  return `sudo install -d -m 755 ${quoteShellArg(dir)} && sudo install -m 644 ${quoteShellArg(sourcePath)} ${quoteShellArg(targetPath)}`;
}

async function defaultRunCommand(cmd: string[]): Promise<number> {
  try {
    const child = Bun.spawn(cmd, { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
    return await child.exited;
  } catch {
    return 1;
  }
}

async function filesMatch(sourceBytes: Buffer, targetPath: string): Promise<boolean> {
  try {
    const existingBytes = await readFile(targetPath);
    return sourceBytes.equals(existingBytes);
  } catch {
    return false;
  }
}

// Copies a generated file into a managed system location (such as `/etc/codex/requirements.toml`),
// using noninteractive `sudo -n` when root ownership is required and leaving a manual command
// if elevation requires a password.
export async function applyManagedFileTarget(
  target: IManagedFileBootstrapTarget,
  options: IApplyManagedFileOptions = {},
): Promise<IManagedFileApplyResult> {
  if (!existsSync(target.sourcePath)) {
    return { action: "skipped" };
  }

  const sourceBytes = await readFile(target.sourcePath);
  if (await filesMatch(sourceBytes, target.targetPath)) {
    return { action: "unchanged" };
  }

  const isRoot = options.isRoot ?? process.getuid?.() === 0;
  if (!target.requiresRoot || isRoot) {
    await mkdir(dirname(target.targetPath), { recursive: true });
    await writeFile(target.targetPath, sourceBytes);
    await chmod(target.targetPath, 0o644);
    return { action: "installed" };
  }

  const runCommand = options.runCommand ?? defaultRunCommand;
  const targetDir = dirname(target.targetPath);
  const mkdirCode = await runCommand(["sudo", "-n", "install", "-d", "-m", "755", targetDir]);
  if (mkdirCode !== 0) {
    return { action: "needs_sudo", command: buildManualInstallCommand(target.sourcePath, target.targetPath) };
  }
  const installCode = await runCommand(["sudo", "-n", "install", "-m", "644", target.sourcePath, target.targetPath]);
  if (installCode !== 0) {
    return { action: "needs_sudo", command: buildManualInstallCommand(target.sourcePath, target.targetPath) };
  }
  return { action: "installed" };
}
