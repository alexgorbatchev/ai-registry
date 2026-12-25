import { factory_testRoot } from "./fixtures";
import { afterAll, afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, chmod } from "node:fs/promises";
import { delimiter, join, relative, resolve } from "node:path";

import { scheduledUpdate } from "../scheduledUpdate";
import { REPOSITORY_ROOT, readTimestampedLog } from "./helpers";

const PARENT_PATH = factory_testRoot("scheduled-update-tests");
const testDirectories: string[] = [];

async function run(cwd: string, cmd: string[]): Promise<string> {
  const subprocess = Bun.spawn(cmd, {
    cwd,
    env: { ...process.env, AGENT: "0", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(subprocess.stdout).text(),
    new Response(subprocess.stderr).text(),
    subprocess.exited,
  ]);
  expect(exitCode, stderr).toBe(0);
  return stdout.trim();
}

async function createRepository() {
  await mkdir(PARENT_PATH, { recursive: true });
  const testPath = await mkdtemp(join(PARENT_PATH, "run-"));
  testDirectories.push(testPath);
  const remotePath = join(testPath, "remote");
  const repositoryPath = join(testPath, "checkout");
  await run(testPath, ["git", "init", "--initial-branch=main", remotePath]);
  await run(remotePath, ["git", "config", "user.name", "Test Author"]);
  await run(remotePath, ["git", "config", "user.email", "test@example.invalid"]);
  await run(remotePath, ["git", "config", "receive.denyCurrentBranch", "updateInstead"]);
  await Bun.write(join(remotePath, ".gitignore"), ".tmp/\n.state/\n");
  await Bun.write(join(remotePath, "content.txt"), "initial\n");
  await Bun.write(join(remotePath, "local.txt"), "initial\n");
  await Bun.write(join(remotePath, ".cronrc"), "*/5 * * * * just scheduled-update\n");
  await Bun.write(
    join(remotePath, "justfile"),
    [
      "bootstrap *args:",
      "    bun bootstrap.ts {{args}}",
      "",
      "cron-enable:",
      "    test ! -e .tmp/bootstrap-count",
      "    mkdir -p .tmp && echo approved > .tmp/cron-enable",
      "",
    ].join("\n"),
  );
  await Bun.write(
    join(remotePath, "bootstrap.ts"),
    [
      'await Bun.write(".tmp/bootstrap-args.json", JSON.stringify(process.argv.slice(2)));',
      'if (await Bun.file(".tmp/fail-bootstrap").exists()) process.exit(7);',
      'await Bun.write(".tmp/settings-auto-commit", process.env.AI_REGISTRY_SETTINGS_AUTO_COMMIT ?? "unset");',
      'await Bun.write(".tmp/refresh", process.env.AI_REGISTRY_SCHEDULED_REFRESH ?? "unset");',
      'const file = Bun.file(".tmp/bootstrap-count");',
      "const count = await file.exists() ? Number(await file.text()) : 0;",
      "await Bun.write(file, String(count + 1));",
    ].join("\n"),
  );
  await run(remotePath, ["git", "add", "."]);
  await run(remotePath, ["git", "commit", "-m", "initial"]);
  await run(testPath, ["git", "clone", remotePath, repositoryPath]);
  return { remotePath, repositoryPath };
}

async function advanceRemote(remotePath: string): Promise<void> {
  await Bun.write(join(remotePath, "content.txt"), "updated\n");
  await run(remotePath, ["git", "add", "content.txt"]);
  await run(remotePath, ["git", "commit", "-m", "update"]);
}

afterEach(async () => {
  for (const directory of testDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
  delete process.env.AI_REGISTRY_OVERLAY;
});

afterAll(async () => {
  await rm(PARENT_PATH, { recursive: true, force: true });
});

describe("scheduledUpdate", () => {
  it("runs the locked entrypoint from another working directory", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    for (const sourcePath of [
      "packages/registry-cli/src/bin/scheduled-update.ts",
      "packages/registry-cli/src/bin/scheduled-update-logger.ts",
      "packages/registry-cli/src/bin/scheduled-update-worker.ts",
      "packages/registry-cli/src/lib/runLockedScheduledUpdate.ts",
      "packages/registry-cli/src/lib/runLoggedScheduledUpdate.ts",
      "packages/registry-cli/src/lib/pruneScheduledUpdateLog.ts",
      "packages/registry-cli/src/lib/writeTimestampedOutput.ts",
      "packages/registry-cli/src/lib/scheduledUpdate.ts",
      "packages/registry-cli/src/lib/getRegistryPaths.ts",
      "packages/registry-cli/src/lib/pullWithRebase.ts",
      "packages/registry-cli/src/lib/pushScheduledCommits.ts",
      "packages/registry-cli/src/lib/getErrorMessage.ts",
      "packages/registry-cli/src/lib/getScheduledUpdatePaths.ts",
      "packages/registry-cli/src/lib/readCommandLine.ts",
      "packages/registry-cli/src/lib/entryPointCommandLines.ts",
    ]) {
      await Bun.write(join(repositoryPath, sourcePath), Bun.file(resolve(REPOSITORY_ROOT, sourcePath)));
    }
    await Bun.write(join(repositoryPath, ".git/info/exclude"), "packages/\n");
    await Bun.write(join(repositoryPath, ".state/scheduled-update.log"), "[2000-01-01 00:00] expired\n");
    expect(
      await run(remotePath, [
        process.execPath,
        join(repositoryPath, "packages/registry-cli/src/bin/scheduled-update.ts"),
      ]),
    ).toBe(`[OK] scheduled update: completed; log: ${repositoryPath}/.state/scheduled-update.log`);
    expect(await readTimestampedLog(join(repositoryPath, ".state/scheduled-update.log"))).toBe(
      "Already up to date.\nbun bootstrap.ts -y\n[OK] scheduled update: bootstrapped\n",
    );
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
  });

  it("bootstraps on every run with settings auto-commit disabled even when the pull brings no commits", async () => {
    const { repositoryPath } = await createRepository();
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
    expect(await Bun.file(join(repositoryPath, ".tmp/settings-auto-commit")).text()).toBe("0");
    expect(await Bun.file(join(repositoryPath, ".tmp/refresh")).text()).toBe("1");
  });

  it("pulls commits and bootstraps with auto-confirm while suppressing Git hooks", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    const hooksPath = join(repositoryPath, ".git/hooks");
    const hookPath = join(hooksPath, "post-merge");
    await Bun.write(hookPath, "#!/bin/sh\nprintf hook > .tmp/hook-ran\n");
    await chmod(hookPath, 0o755);
    await advanceRemote(remotePath);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, "content.txt")).text()).toBe("updated\n");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-args.json")).json()).toEqual(["-y"]);
    expect(await Bun.file(join(repositoryPath, ".tmp/hook-ran")).exists()).toBe(false);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("2");
  });

  it("approves a pulled .cronrc change before bootstrapping", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await Bun.write(join(remotePath, ".cronrc"), "*/30 * * * * just scheduled-update\n");
    await run(remotePath, ["git", "commit", "-am", "schedule"]);

    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, ".tmp/cron-enable")).text()).toBe("approved\n");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
  });

  it("pulls every overlay before bootstrap, resolving relative paths and repeated repository subdirectories", async () => {
    const primary = await createRepository();
    const first = await createRepository();
    const second = await createRepository();
    const nested = join(first.repositoryPath, ".tmp", "overlay");
    await mkdir(nested, { recursive: true });
    const overlayFiles = [first.repositoryPath, second.repositoryPath].map((path) => join(path, "content.txt"));
    const bootstrapFile = Bun.file(join(primary.remotePath, "bootstrap.ts"));
    await Bun.write(
      bootstrapFile,
      `${await bootstrapFile.text()}\nawait Bun.write(".tmp/overlays.json", JSON.stringify(await Promise.all(${JSON.stringify(overlayFiles)}.map(path => Bun.file(path).text()))));\n`,
    );
    await run(primary.remotePath, ["git", "commit", "-am", "observe overlays during bootstrap"]);
    await advanceRemote(first.remotePath);
    await advanceRemote(second.remotePath);
    process.env.AI_REGISTRY_OVERLAY = [
      relative(primary.repositoryPath, first.repositoryPath),
      second.repositoryPath,
      nested,
      first.repositoryPath,
      primary.repositoryPath,
    ].join(delimiter);
    const pulls: string[] = [];
    expect(
      await scheduledUpdate(
        primary.repositoryPath,
        process.execPath,
        async (cmd, _capture, cwd = primary.repositoryPath) => {
          pulls.push(...cmd.filter((argument) => argument === "pull").map(() => cwd));
          return run(cwd, cmd);
        },
      ),
    ).toBe("bootstrapped");
    expect(await Bun.file(join(primary.repositoryPath, ".tmp/overlays.json")).json()).toEqual([
      "updated\n",
      "updated\n",
    ]);
    expect(pulls).toEqual([primary.repositoryPath, second.repositoryPath, first.repositoryPath]);
  });

  it("updates clean overlays while preserving dirty primary and overlay checkouts", async () => {
    const primary = await createRepository();
    const dirty = await createRepository();
    const clean = await createRepository();
    await Bun.write(join(primary.repositoryPath, "local.txt"), "primary edit\n");
    await Bun.write(join(dirty.repositoryPath, "local.txt"), "overlay edit\n");
    await advanceRemote(dirty.remotePath);
    await advanceRemote(clean.remotePath);
    const dirtyHead = await run(dirty.repositoryPath, ["git", "rev-parse", "HEAD"]);
    process.env.AI_REGISTRY_OVERLAY = [dirty.repositoryPath, clean.repositoryPath].join(delimiter);

    expect(await scheduledUpdate(primary.repositoryPath, process.execPath)).toBe("bootstrapped-without-pull");
    expect(await run(dirty.repositoryPath, ["git", "rev-parse", "HEAD"])).toBe(dirtyHead);
    expect(await Bun.file(join(dirty.repositoryPath, "local.txt")).text()).toBe("overlay edit\n");
    expect(await Bun.file(join(primary.repositoryPath, "local.txt")).text()).toBe("primary edit\n");
    expect(await Bun.file(join(clean.repositoryPath, "content.txt")).text()).toBe("updated\n");
    expect(await Bun.file(join(primary.repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
  });

  it("does not bootstrap or push the primary after an overlay pull fails", async () => {
    const primary = await createRepository();
    const overlay = await createRepository();
    const remoteHead = await run(primary.remotePath, ["git", "rev-parse", "HEAD"]);
    await run(primary.repositoryPath, [
      "git",
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    await run(overlay.repositoryPath, ["git", "remote", "set-url", "origin", join(overlay.repositoryPath, "missing")]);
    process.env.AI_REGISTRY_OVERLAY = overlay.repositoryPath;

    await expect(scheduledUpdate(primary.repositoryPath, process.execPath)).rejects.toThrow(
      "Update failed and was rolled back:",
    );
    expect(await Bun.file(join(primary.repositoryPath, ".tmp/bootstrap-count")).exists()).toBe(false);
    expect(await run(primary.remotePath, ["git", "rev-parse", "HEAD"])).toBe(remoteHead);
    expect(await Bun.file(join(overlay.repositoryPath, ".state/scheduled-update-recovery.json")).exists()).toBe(false);
  });

  it("rebases overlay commits without pushing them", async () => {
    const primary = await createRepository();
    const overlay = await createRepository();
    await advanceRemote(overlay.remotePath);
    const incoming = await run(overlay.remotePath, ["git", "rev-parse", "HEAD"]);
    await run(overlay.repositoryPath, ["git", "config", "user.name", "Test"]);
    await run(overlay.repositoryPath, ["git", "config", "user.email", "test@example.invalid"]);
    await run(overlay.repositoryPath, ["git", "commit", "--allow-empty", "-m", "local overlay"]);
    process.env.AI_REGISTRY_OVERLAY = overlay.repositoryPath;

    expect(await scheduledUpdate(primary.repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await run(overlay.repositoryPath, ["git", "rev-parse", "HEAD^"])).toBe(incoming);
    expect(await run(overlay.remotePath, ["git", "rev-parse", "HEAD"])).toBe(incoming);
  });

  it("blocks bootstrap when an overlay has an interrupted update", async () => {
    const primary = await createRepository();
    const overlay = await createRepository();
    const recoveryPath = join(overlay.repositoryPath, ".state/scheduled-update-recovery.json");
    await Bun.write(recoveryPath, JSON.stringify({ before: "interrupted" }));
    process.env.AI_REGISTRY_OVERLAY = overlay.repositoryPath;

    await expect(scheduledUpdate(primary.repositoryPath, process.execPath)).rejects.toThrow(
      `An interrupted update needs recovery. Inspect ${recoveryPath} before retrying.`,
    );
    expect(await Bun.file(join(primary.repositoryPath, ".tmp/bootstrap-count")).exists()).toBe(false);
    expect(await Bun.file(recoveryPath).json()).toEqual({ before: "interrupted" });
  });

  it("leaves the schedule approval alone when the pull does not change .cronrc", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await advanceRemote(remotePath);

    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, ".tmp/cron-enable")).exists()).toBe(false);
  });

  it("skips the pull and bootstraps when uncommitted edits would conflict", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await advanceRemote(remotePath);
    await Bun.write(join(repositoryPath, "content.txt"), "local\n");
    const before = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    const status = await run(repositoryPath, ["git", "status", "--porcelain"]);
    const modified = Bun.file(join(repositoryPath, "content.txt")).lastModified;
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-without-pull");
    expect(await run(repositoryPath, ["git", "rev-parse", "HEAD"])).toBe(before);
    expect(await run(repositoryPath, ["git", "status", "--porcelain"])).toBe(status);
    expect(await Bun.file(join(repositoryPath, "content.txt")).text()).toBe("local\n");
    // The commit sweep's quiet window depends on this timestamp standing still.
    expect(Bun.file(join(repositoryPath, "content.txt")).lastModified).toBe(modified);
    expect(await run(repositoryPath, ["git", "reflog", "refs/stash"]).catch(() => "")).toBe("");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
  });

  it.each([
    ["staged", "local.txt", true],
    ["unstaged", "local.txt", false],
    ["untracked", "new.txt", false],
  ])("does not pull with %s changes", async (_kind, path, shouldStage) => {
    const { remotePath, repositoryPath } = await createRepository();
    await Bun.write(join(repositoryPath, path), "local\n");
    if (shouldStage) await run(repositoryPath, ["git", "add", path]);
    const status = await run(repositoryPath, ["git", "status", "--porcelain"]);
    const before = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    await advanceRemote(remotePath);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-without-pull");
    expect(await run(repositoryPath, ["git", "rev-parse", "HEAD"])).toBe(before);
    expect(await run(repositoryPath, ["git", "status", "--porcelain"])).toBe(status);
  });

  it("pulls again once the checkout is clean", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await Bun.write(join(repositoryPath, "local.txt"), "local\n");
    await advanceRemote(remotePath);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-without-pull");
    await run(repositoryPath, ["git", "restore", "local.txt"]);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, "content.txt")).text()).toBe("updated\n");
  });

  it("holds outgoing commits while uncommitted edits block the pull", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    await Bun.write(join(repositoryPath, "local.txt"), "local\n");
    const remoteHead = await run(remotePath, ["git", "rev-parse", "HEAD"]);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-without-pull");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(remoteHead);
  });

  it("bootstraps a dirty checkout without touching local edits when no new commits arrive", async () => {
    const { repositoryPath } = await createRepository();
    await Bun.write(join(repositoryPath, "content.txt"), "local\n");
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-without-pull");
    expect(await Bun.file(join(repositoryPath, "content.txt")).text()).toBe("local\n");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
  });

  it("does not bootstrap after a failed pull", async () => {
    const { repositoryPath } = await createRepository();
    await run(repositoryPath, ["git", "remote", "set-url", "origin", join(repositoryPath, "missing")]);
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow(
      "Command failed (exit code 1): git",
    );
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).exists()).toBe(false);
  });

  it("rebases divergent local commits even when fast-forward-only pulls are configured", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await advanceRemote(remotePath);
    const incoming = await run(remotePath, ["git", "rev-parse", "HEAD"]);
    await run(repositoryPath, ["git", "config", "pull.rebase", "true"]);
    await run(repositoryPath, ["git", "config", "pull.ff", "only"]);
    await run(repositoryPath, ["git", "config", "merge.autostash", "true"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    const before = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    await run(repositoryPath, ["git", "branch", "other-branch"]);
    await run(repositoryPath, ["git", "config", "rebase.updateRefs", "true"]);
    const hooksPath = join(repositoryPath, ".git/hooks");
    await Bun.write(join(hooksPath, "post-rewrite"), "#!/bin/sh\nmkdir -p .tmp\nprintf rewritten > .tmp/hook-ran\n");
    await chmod(join(hooksPath, "post-rewrite"), 0o755);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-and-pushed");
    expect(await run(repositoryPath, ["git", "rev-parse", "HEAD^"])).toBe(incoming);
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(
      await run(repositoryPath, ["git", "rev-parse", "HEAD"]),
    );
    expect(await run(repositoryPath, ["git", "log", "-1", "--format=%s"])).toBe("local");
    expect(await run(repositoryPath, ["git", "rev-parse", "other-branch"])).toBe(before);
    expect(await Bun.file(join(repositoryPath, ".tmp/hook-ran")).exists()).toBe(false);
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
  });

  it("bootstraps and pushes local commits when the pull has no new commits", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    const head = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-and-pushed");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(head);
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
  });

  it("skips pushing when there are no outgoing commits", async () => {
    const { repositoryPath } = await createRepository();
    const hookPath = join(repositoryPath, ".git/hooks/pre-push");
    await Bun.write(hookPath, "#!/bin/sh\nprintf attempted > .tmp/push-attempted\nexit 1\n");
    await chmod(hookPath, 0o755);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, ".tmp/push-attempted")).exists()).toBe(false);
  });

  it("retries a rejected push on the next run", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    const remoteBefore = await run(remotePath, ["git", "rev-parse", "HEAD"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    const hookPath = join(remotePath, ".git/hooks/pre-receive");
    await Bun.write(hookPath, "#!/bin/sh\nexit 1\n");
    await chmod(hookPath, 0o755);
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow("Command failed (exit code 1)");
    const head = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(remoteBefore);
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
    await Bun.file(hookPath).delete();
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-and-pushed");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(head);
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("2");
  });

  it("does not push local commits until bootstrap succeeds", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    const remoteBefore = await run(remotePath, ["git", "rev-parse", "HEAD"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    await Bun.write(join(repositoryPath, ".tmp/fail-bootstrap"), "fail");
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow("Command failed (exit code 7)");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(remoteBefore);
    await Bun.file(join(repositoryPath, ".tmp/fail-bootstrap")).delete();
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-and-pushed");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(
      await run(repositoryPath, ["git", "rev-parse", "HEAD"]),
    );
  });

  it("pushes only the upstream branch despite other push defaults and local tags", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await run(repositoryPath, ["git", "branch", "-m", "work"]);
    await run(repositoryPath, ["git", "remote", "rename", "origin", "publish"]);
    await run(repositoryPath, ["git", "config", "remote.pushDefault", "nonexistent"]);
    await run(repositoryPath, ["git", "config", "remote.publish.mirror", "true"]);
    await run(repositoryPath, ["git", "config", "push.followTags", "true"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "tag",
      "-a",
      "local-tag",
      "-m",
      "local tag",
    ]);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-and-pushed");
    expect(await run(remotePath, ["git", "rev-parse", "main"])).toBe(
      await run(repositoryPath, ["git", "rev-parse", "work"]),
    );
    expect(await run(remotePath, ["git", "for-each-ref", "--format=%(refname)"])).toBe("refs/heads/main");
  });

  it("keeps both sides intact when the remote advances between pull and push", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    const head = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    const hookPath = join(repositoryPath, ".git/hooks/pre-push");
    await Bun.write(hookPath, `#!/bin/sh\ngit -C '${remotePath}' commit --allow-empty -m race\n`);
    await chmod(hookPath, 0o755);
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow("Command failed (exit code 1)");
    expect(await run(repositoryPath, ["git", "rev-parse", "HEAD"])).toBe(head);
    expect(await run(remotePath, ["git", "log", "-1", "--format=%s"])).toBe("race");
    await Bun.file(hookPath).delete();
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-and-pushed");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(
      await run(repositoryPath, ["git", "rev-parse", "HEAD"]),
    );
  });

  it.each([
    "https://github.com/example/registry.git",
    "git@github.com:example/registry.git",
    "ssh://git@github.com/example/registry.git",
    "ssh://git@ssh.github.com:443/example/registry.git",
    "https://github.com/example/registry.git\nssh://git@example.invalid/registry.git",
  ])("blocks private content in outgoing history to %s even when later removed", async (destination) => {
    const { remotePath, repositoryPath } = await createRepository();
    const remoteBefore = await run(remotePath, ["git", "rev-parse", "HEAD"]);
    await Bun.write(join(repositoryPath, "private.txt"), ["internal", "private-a", "invalid"].join("."));
    await run(repositoryPath, ["git", "add", "private.txt"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-m",
      "add content",
    ]);
    await run(repositoryPath, ["git", "rm", "private.txt"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-m",
      "remove content",
    ]);
    const overrides = new Map([["git remote get-url --push --all origin", destination]]);
    await expect(
      scheduledUpdate(
        repositoryPath,
        process.execPath,
        async (cmd) => overrides.get(cmd.join(" ")) ?? run(repositoryPath, cmd),
      ),
    ).rejects.toThrow(
      "Push blocked: outgoing commits contain private internal domains. Anonymize them before retrying.",
    );
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(remoteBefore);
  });

  it("blocks private domains in outgoing commit messages before pushing to GitHub", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    const remoteBefore = await run(remotePath, ["git", "rev-parse", "HEAD"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      ["INTERNAL", "PRIVATE-B", "INVALID"].join("."),
    ]);
    const overrides = new Map([["git remote get-url --push --all origin", "https://github.com/example/registry.git"]]);
    await expect(
      scheduledUpdate(
        repositoryPath,
        process.execPath,
        async (cmd) => overrides.get(cmd.join(" ")) ?? run(repositoryPath, cmd),
      ),
    ).rejects.toThrow(
      "Push blocked: outgoing commits contain private internal domains. Anonymize them before retrying.",
    );
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(remoteBefore);
  });

  it("allows public outgoing content after inspecting GitHub destinations", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "public content",
    ]);
    const overrides = new Map([["git remote get-url --push --all origin", "https://github.com/example/registry.git"]]);
    expect(
      await scheduledUpdate(
        repositoryPath,
        process.execPath,
        async (cmd) => overrides.get(cmd.join(" ")) ?? run(repositoryPath, cmd),
      ),
    ).toBe("bootstrapped-and-pushed");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(
      await run(repositoryPath, ["git", "rev-parse", "HEAD"]),
    );
  });

  it("supports file URLs for an upstream remote", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await run(repositoryPath, ["git", "remote", "set-url", "origin", `file://${remotePath}`]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped-and-pushed");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(
      await run(repositoryPath, ["git", "rev-parse", "HEAD"]),
    );
  });

  it.each([
    "transport::unknown",
    "",
    "ftp://example.invalid/registry.git",
    "https://github.com/example/registry.git\ntransport::unknown",
  ])("refuses a push when a destination cannot be verified: %s", async (destination) => {
    const { remotePath, repositoryPath } = await createRepository();
    const remoteBefore = await run(remotePath, ["git", "rev-parse", "HEAD"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-m",
      "local",
    ]);
    const overrides = new Map([["git remote get-url --push --all origin", destination]]);
    await expect(
      scheduledUpdate(
        repositoryPath,
        process.execPath,
        async (cmd) => overrides.get(cmd.join(" ")) ?? run(repositoryPath, cmd),
      ),
    ).rejects.toThrow("Cannot determine the push destination; inspect the upstream remote before retrying.");
    expect(await run(remotePath, ["git", "rev-parse", "HEAD"])).toBe(remoteBefore);
  });

  it("aborts a conflicting rebase without bootstrapping", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await Bun.write(join(repositoryPath, "content.txt"), "local committed\n");
    await run(repositoryPath, ["git", "add", "content.txt"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-m",
      "local",
    ]);
    const before = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    await advanceRemote(remotePath);
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow(
      "Command failed (exit code 1): git",
    );
    expect(await run(repositoryPath, ["git", "rev-parse", "HEAD"])).toBe(before);
    expect(await run(repositoryPath, ["git", "status", "--porcelain"])).toBe("");
    expect(await Bun.file(join(repositoryPath, "content.txt")).text()).toBe("local committed\n");
    expect(await run(repositoryPath, ["git", "diff", "--name-only", "--diff-filter=U"])).toBe("");
    expect(await Bun.file(join(repositoryPath, ".state/scheduled-update-recovery.json")).exists()).toBe(false);
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).exists()).toBe(false);
  });

  it("stops before pulling when an interrupted update needs recovery", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await advanceRemote(remotePath);
    const before = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    await Bun.write(join(repositoryPath, ".state/scheduled-update-recovery.json"), JSON.stringify({ before }));
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow(
      "An interrupted update needs recovery.",
    );
    expect(await run(repositoryPath, ["git", "rev-parse", "HEAD"])).toBe(before);
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).exists()).toBe(false);
  });

  it("leaves an existing conflicted rebase untouched", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await Bun.write(join(repositoryPath, "content.txt"), "local committed\n");
    await run(repositoryPath, ["git", "add", "content.txt"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-m",
      "local",
    ]);
    await advanceRemote(remotePath);
    await run(repositoryPath, ["git", "fetch"]);
    expect(
      Bun.spawnSync(["git", "-c", "core.hooksPath=/dev/null", "rebase", "origin/main"], {
        cwd: repositoryPath,
        stdout: "ignore",
        stderr: "ignore",
      }).exitCode,
    ).toBe(1);
    const before = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    const status = await run(repositoryPath, ["git", "status", "--porcelain"]);
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow(
      "Finish the existing Git operation before running a scheduled update.",
    );
    expect(await run(repositoryPath, ["git", "rev-parse", "HEAD"])).toBe(before);
    expect(await run(repositoryPath, ["git", "status", "--porcelain"])).toBe(status);
    expect(await Bun.file(join(repositoryPath, ".state/scheduled-update-recovery.json")).exists()).toBe(false);
  });

  it("stops future runs when rollback fails", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await Bun.write(join(repositoryPath, "content.txt"), "local committed\n");
    await run(repositoryPath, ["git", "add", "content.txt"]);
    await run(repositoryPath, [
      "git",
      "-c",
      "user.name=Test Author",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-m",
      "local",
    ]);
    const before = await run(repositoryPath, ["git", "rev-parse", "HEAD"]);
    await advanceRemote(remotePath);
    await expect(
      scheduledUpdate(repositoryPath, process.execPath, async (cmd) => {
        if (cmd.includes("--abort")) throw new Error("rebase abort failed");
        return run(repositoryPath, cmd);
      }),
    ).rejects.toThrow("Recovery failed: rebase abort failed");
    expect(await Bun.file(join(repositoryPath, ".state/scheduled-update-recovery.json")).json()).toEqual({ before });
    await run(repositoryPath, ["git", "rebase", "--abort"]);
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow(
      "An interrupted update needs recovery.",
    );
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).exists()).toBe(false);
  });

  it("retries a failed bootstrap on the next run even without new commits", async () => {
    const { remotePath, repositoryPath } = await createRepository();
    await advanceRemote(remotePath);
    await Bun.write(join(repositoryPath, ".tmp/fail-bootstrap"), "fail");
    await expect(scheduledUpdate(repositoryPath, process.execPath)).rejects.toThrow("Command failed (exit code 7)");
    await Bun.file(join(repositoryPath, ".tmp/fail-bootstrap")).delete();
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("1");
    expect(await scheduledUpdate(repositoryPath, process.execPath)).toBe("bootstrapped");
    expect(await Bun.file(join(repositoryPath, ".tmp/bootstrap-count")).text()).toBe("2");
  });
});
