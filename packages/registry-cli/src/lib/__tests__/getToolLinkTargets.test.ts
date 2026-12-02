import { factory_testRoot } from "./fixtures";
import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "fs/promises";
import { join } from "path";

import { expandLinkTarget, getToolLinkTargets } from "../getToolLinkTargets";

const TEST_ROOT = factory_testRoot("getToolLinkTargets");

async function createTestDirectory(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true });
  return mkdtemp(join(TEST_ROOT, "case-"));
}

describe("expandLinkTarget", () => {
  afterEach(async () => {
    await rm(TEST_ROOT, { recursive: true, force: true });
  });

  it("returns a target without patterns unchanged, whether or not it exists", async () => {
    const root = await createTestDirectory();

    expect(await expandLinkTarget(join(root, "missing", "settings.json"))).toEqual([
      join(root, "missing", "settings.json"),
    ]);
  });

  it("links into every matching real directory, appending the literal segments after the last pattern", async () => {
    const root = await createTestDirectory();
    for (const path of ["userdata/providers/agent/b2", "dev/providers/agent/a1", "dev/providers/agent/.hidden"]) {
      await mkdir(join(root, path), { recursive: true });
    }
    await mkdir(join(root, "other", "providers", "agent", "skipped"), { recursive: true });
    await writeFile(join(root, "dev", "providers", "agent", "stray-file"), "");
    await symlink(join(root, "dev", "providers", "agent", "a1"), join(root, "dev", "providers", "agent", "linked"));

    expect(await expandLinkTarget(join(root, "{userdata,dev}", "providers", "agent", "*", "config", "x.json"))).toEqual(
      [
        join(root, "dev", "providers", "agent", ".hidden", "config", "x.json"),
        join(root, "dev", "providers", "agent", "a1", "config", "x.json"),
        join(root, "userdata", "providers", "agent", "b2", "config", "x.json"),
      ],
    );
  });

  it("finds nothing when the folder before the first pattern is missing", async () => {
    const root = await createTestDirectory();

    expect(await expandLinkTarget(join(root, "missing", "*", "x.json"))).toEqual([]);
  });

  it("rejects a pattern in the link's own name", async () => {
    const root = await createTestDirectory();

    await expect(expandLinkTarget(join(root, "*.json"))).rejects.toThrow(
      `Link target ${join(root, "*.json")} must end in a literal name; only its folders can be patterns`,
    );
  });
});

describe("getToolLinkTargets", () => {
  const originalHome = process.env.TOOL_LINK_TEST_HOME;

  afterEach(async () => {
    if (originalHome === undefined) delete process.env.TOOL_LINK_TEST_HOME;
    else process.env.TOOL_LINK_TEST_HOME = originalHome;
    await rm(TEST_ROOT, { recursive: true, force: true });
  });

  it("turns each tool's declared links into link targets that keep existing content", async () => {
    const root = await createTestDirectory();
    const hostDir = join(root, "host");
    await mkdir(join(hostDir, "one"), { recursive: true });
    await mkdir(join(hostDir, "two"), { recursive: true });
    process.env.TOOL_LINK_TEST_HOME = hostDir;
    const linkingTool = join(root, "tools", "linking-tool");
    await mkdir(linkingTool, { recursive: true });
    await writeFile(
      join(linkingTool, "tool.json"),
      JSON.stringify({
        links: [
          { source: "shared/rule.md", target: "${TOOL_LINK_TEST_HOME}/*/rule.md", description: "Host rule" },
          { source: "/etc/settings.json", target: join(root, "single", "settings.json") },
        ],
      }),
    );
    const plainTool = join(root, "tools", "plain-tool");
    await mkdir(plainTool, { recursive: true });

    expect(await getToolLinkTargets([linkingTool, plainTool])).toEqual([
      {
        kind: "link",
        sourcePath: join(linkingTool, "shared", "rule.md"),
        targetPath: join(hostDir, "one", "rule.md"),
        description: "Host rule",
        keepExistingContent: true,
      },
      {
        kind: "link",
        sourcePath: join(linkingTool, "shared", "rule.md"),
        targetPath: join(hostDir, "two", "rule.md"),
        description: "Host rule",
        keepExistingContent: true,
      },
      {
        kind: "link",
        sourcePath: "/etc/settings.json",
        targetPath: join(root, "single", "settings.json"),
        description: "linking-tool settings.json",
        keepExistingContent: true,
      },
    ]);
  });
});
