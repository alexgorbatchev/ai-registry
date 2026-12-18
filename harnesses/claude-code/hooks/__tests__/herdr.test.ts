import { expect, test } from "bun:test";
import {
  paneHostsProcess,
  projectName,
  readPaneShellPid,
  readParentPids,
  readProject,
  readWorkspaceLabel,
  type Runner,
  spawnRunner,
  spawnWithStatus,
} from "../herdr";

const HERDR = { HERDR_WORKSPACE_ID: "w2J", HERDR_BIN_PATH: "/opt/herdr dir/herdr" };

const INPUT = JSON.stringify({ hook_event_name: "Stop", cwd: "/src/repos/dotfiles-cli" });

/** Answer `herdr workspace get` with the given label, recording every call. */
function workspaceRunner(label: unknown, calls: string[][] = []): Runner {
  return async (argv) => {
    calls.push(argv);
    return JSON.stringify({ result: { workspace: { label } } });
  };
}

const failingRunner: Runner = async () => undefined;

test("names the project from the hook input's cwd", () => {
  expect(projectName(INPUT)).toBe("dotfiles-cli");
  expect(projectName("{}")).toBeUndefined();
  expect(projectName("")).toBeUndefined();
});

test("reads the workspace label through the configured herdr binary", async () => {
  const calls: string[][] = [];
  expect(await readWorkspaceLabel(HERDR, workspaceRunner("  dotfiles ", calls))).toBe("dotfiles");
  expect(calls).toEqual([["/opt/herdr dir/herdr", "workspace", "get", "w2J"]]);
});

test("reports no workspace label when herdr cannot supply one", async () => {
  expect(await readWorkspaceLabel({}, workspaceRunner("dotfiles"))).toBeUndefined();
  expect(await readWorkspaceLabel(HERDR, failingRunner)).toBeUndefined();
  expect(await readWorkspaceLabel(HERDR, async () => "not json")).toBeUndefined();
  expect(await readWorkspaceLabel(HERDR, workspaceRunner(" "))).toBeUndefined();
  expect(await readWorkspaceLabel(HERDR, workspaceRunner(42))).toBeUndefined();
});

test("prefers the workspace label over the session folder", async () => {
  expect(await readProject(INPUT, HERDR, workspaceRunner("dotfiles"))).toBe("dotfiles");
  expect(await readProject(INPUT, HERDR, failingRunner)).toBe("dotfiles-cli");
});

test("reports the exit status and stdout, or no status when the command cannot start", async () => {
  const env = { PATH: process.env.PATH ?? "" };
  expect(await spawnWithStatus(["/bin/sh", "-c", "printf out; exit 64"], env)).toEqual({ status: 64, stdout: "out" });
  expect(await spawnWithStatus(["/nonexistent/binary"], env)).toEqual({ status: undefined, stdout: "" });
});

test("returns stdout only for commands that succeed", async () => {
  const env = { PATH: process.env.PATH ?? "" };
  expect(await spawnRunner(["/bin/sh", "-c", "printf ok"], env)).toBe("ok");
  expect(await spawnRunner(["/bin/sh", "-c", "exit 3"], env)).toBeUndefined();
  expect(await spawnRunner(["/nonexistent/binary"], env)).toBeUndefined();
});

test("reads the pane shell pid and parses parent pids from ps", async () => {
  const calls: string[][] = [];
  const env = { ...HERDR, HERDR_PANE_ID: "w2J:pE" };
  const runner: Runner = async (argv) => {
    calls.push(argv);
    if (argv[0] === "ps") return "  1     0\n100     1\n200   100\n300   200\n";
    return JSON.stringify({ result: { process_info: { shell_pid: 100 } } });
  };
  expect(await readPaneShellPid({}, runner)).toBeUndefined();
  expect(await readPaneShellPid(env, failingRunner)).toBeUndefined();
  expect(await readPaneShellPid(env, async () => "not json")).toBeUndefined();
  expect(
    await readPaneShellPid(env, async () => JSON.stringify({ result: { process_info: { shell_pid: 0 } } })),
  ).toBeUndefined();
  expect(await readPaneShellPid(env, runner)).toBe(100);
  expect(await readParentPids(env, failingRunner)).toBeUndefined();
  expect(await readParentPids(env, runner)).toEqual(
    new Map([
      [1, 0],
      [100, 1],
      [200, 100],
      [300, 200],
    ]),
  );
  expect(calls).toEqual([
    ["/opt/herdr dir/herdr", "pane", "process-info", "--pane", "w2J:pE"],
    ["ps", "-A", "-o", "pid=", "-o", "ppid="],
  ]);
});

test("reports whether the Herdr pane hosts the given process", async () => {
  const env = { ...HERDR, HERDR_PANE_ID: "w2J:pE" };
  const runner =
    (shellPid: number | undefined, psOutput: string | undefined): Runner =>
    async (argv) => {
      if (argv[0] === "ps") return psOutput;
      return shellPid === undefined ? undefined : JSON.stringify({ result: { process_info: { shell_pid: shellPid } } });
    };
  const tree = "  1     0\n100     1\n200   100\n300   200\n";
  expect(await paneHostsProcess(env, runner(100, tree), 300)).toBe(true);
  expect(await paneHostsProcess(env, runner(999, tree), 300)).toBe(false);
  expect(await paneHostsProcess(env, runner(undefined, tree), 300)).toBe(false);
  expect(await paneHostsProcess(env, runner(100, undefined), 300)).toBe(false);
  expect(await paneHostsProcess(env, runner(100, "300 200\n200 300\n"), 300)).toBe(false);
});
