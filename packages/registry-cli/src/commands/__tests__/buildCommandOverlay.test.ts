import { factory_testRoot } from "./fixtures";
import { afterAll, afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { existsSync } from "fs";
import { cp, mkdir, mkdtemp, rename, rm, writeFile } from "fs/promises";
import { join } from "path";

import { buildCommand } from "../buildCommand";
import { listToolOverlays, type IRegistryPaths } from "../../lib/getRegistryPaths";
import { readGeneratedOutputManifest } from "../../lib/readGeneratedOutputManifest";
import { copyRepositoryHarnesses, loadTestShellEnvironment, REPOSITORY_ROOT } from "./helpers";

const TEST_ROOT = factory_testRoot("build-overlay-tests");

afterAll(async () => {
  await rm(TEST_ROOT, { recursive: true, force: true });
});

describe("buildCommand with overlay", () => {
  let tempDir: string;
  let repoRoot: string;
  let overlayDir: string;
  let registryPaths: IRegistryPaths;

  beforeEach(async () => {
    await mkdir(TEST_ROOT, { recursive: true });
    tempDir = await mkdtemp(join(TEST_ROOT, "case-"));
    repoRoot = join(tempDir, "repo");
    overlayDir = join(tempDir, "overlay");

    await mkdir(join(repoRoot, "skills", "base-skill"), { recursive: true });
    await writeFile(join(repoRoot, "skills", "base-skill", "SKILL.md"), "---\nname: base-skill\n---\n# Base Skill\n");

    await mkdir(join(repoRoot, "commands"), { recursive: true });
    await writeFile(join(repoRoot, "commands", "base-cmd.md"), "---\ndescription: Base command\n---\n# Base Command\n");

    await mkdir(join(repoRoot, "system"), { recursive: true });
    await writeFile(join(repoRoot, "system", "system.md"), "Base prompt\n");

    await copyRepositoryHarnesses(join(repoRoot, "harnesses"));

    // Overlay structure
    await mkdir(join(overlayDir, "skills", "work-skill"), { recursive: true });
    await writeFile(join(overlayDir, "skills", "work-skill", "SKILL.md"), "---\nname: work-skill\n---\n# Work Skill\n");

    await mkdir(join(overlayDir, "commands"), { recursive: true });
    await writeFile(
      join(overlayDir, "commands", "work-cmd.md"),
      "---\ndescription: Work command\n---\n# Work Command\n",
    );

    registryPaths = {
      root: repoRoot,
      tools: [],
      overlays: [overlayDir],
      harnesses: join(repoRoot, "harnesses"),
      skills: join(repoRoot, "skills"),
      commands: join(repoRoot, "commands"),
      systemPrompt: join(repoRoot, "system", "system.md"),
      output: join(repoRoot, ".output"),
      temp: join(repoRoot, ".tmp"),
      state: join(repoRoot, ".state"),
    };
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("never imports a private section after a build is interrupted during settings sync", async () => {
    const options = { hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment };
    await buildCommand(options);
    await Bun.write(
      join(overlayDir, "injectors", "inventory.ts"),
      'export default { connect: () => ({}), refresh: async () => ["private"], render: names => names.join(", ") };',
    );
    const settingsDir = join(registryPaths.state, "settings-sync", "codex");
    const prompt = join(registryPaths.output, "codex/AGENTS.md");
    await rename(settingsDir, settingsDir + ".original");
    await Bun.write(settingsDir, "blocked");
    await expect(buildCommand({ ...options, refresh: [] })).rejects.toThrow();
    expect(await Bun.file(prompt).text()).toBe("Base prompt\n\nprivate\n");
    await rm(settingsDir);
    await rename(settingsDir + ".original", settingsDir);
    await Bun.write(prompt, "Edited while interrupted\n\nprivate\n");
    await expect(buildCommand(options)).rejects.toThrow("edited during an interrupted refresh");
    expect(await Bun.file(registryPaths.systemPrompt).text()).toBe("Base prompt\n");
    await Bun.write(prompt, "Base prompt\n\nprivate\n");
    await buildCommand(options);
    expect(await Bun.file(registryPaths.systemPrompt).text()).toBe("Base prompt\n");
    expect(await Bun.file(prompt).text()).toBe("Base prompt\n\nprivate\n");
  });

  it("refreshes an overlay section once for all five prompts, then recovers only edits to the base", async () => {
    const promptFiles = [
      "antigravity/AGENTS.md",
      "claude-code/CLAUDE.md",
      "codex/AGENTS.md",
      "opencode/AGENTS.md",
      "pi/APPEND_SYSTEM.md",
    ];
    const prompts = () => Promise.all(promptFiles.map((path) => Bun.file(join(registryPaths.output, path)).text()));
    const build = (refresh?: string[]) =>
      buildCommand({ hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment, refresh });
    const section = "\n## Inventory\n\nAvailable items: a, b.\n";
    await Bun.write(
      join(overlayDir, "injectors", "inventory.ts"),
      `
      let calls = 0;
      export default {
        connect: () => ({account: "local"}),
        refresh: async () => ++calls === 1 ? ["a", "b"] : ["unwanted"],
        render: items => "## Inventory\\n\\nAvailable items: " + items.join(", ") + ".",
      };
    `,
    );
    await build();
    expect(await prompts()).toEqual(promptFiles.map(() => "Base prompt\n"));
    await build(["inventory"]);
    expect(await prompts()).toEqual(promptFiles.map(() => "Base prompt\n" + section));
    const edited = join(registryPaths.output, "codex/AGENTS.md");
    await Bun.write(edited, "Edited base\n" + section);
    await expect(build(["missing"])).rejects.toThrow("Unknown system injector: missing");
    expect(await Bun.file(registryPaths.systemPrompt).text()).toBe("Base prompt\n");
    await build();
    expect(await Bun.file(registryPaths.systemPrompt).text()).toBe("Edited base\n");
    expect(await prompts()).toEqual(promptFiles.map(() => "Edited base\n" + section));
    await Bun.write(edited, "Edited base\n" + section.replace("a, b", "c"));
    await expect(build()).rejects.toThrow("generated section");
    expect(await Bun.file(registryPaths.systemPrompt).text()).toBe("Edited base\n");
    await Bun.write(edited, "Edited base\n" + section);
    registryPaths.overlays = [];
    await build();
    expect(await prompts()).toEqual(promptFiles.map(() => "Edited base\n"));
  });

  it("warns on a scheduled outage and returns an error to a manual caller without revealing credentials", async () => {
    await Bun.write(
      join(overlayDir, "injectors", "offline.ts"),
      `
      export default {
        connect: ({ harness }) => harness === "codex" ? { token: "sensitive" } : null,
        refresh: async ({token}) => { throw new Error(token); },
        render: () => "unreachable",
      };
    `,
    );
    const options = {
      hasAutoConfirm: true,
      registryPaths,
      loadShellEnvironment: loadTestShellEnvironment,
      refresh: [],
    };
    const warning = "offline refresh failed. No cached section is available.";
    const warnings = spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await buildCommand({ ...options, scheduled: true });
      expect(warnings.mock.calls.flat()).toEqual([warning]);
      await expect(buildCommand(options)).rejects.toThrow(warning);
      expect(await Bun.file(join(registryPaths.output, "codex/AGENTS.md")).text()).toBe("Base prompt\n");
    } finally {
      warnings.mockRestore();
    }
  });

  it("builds outputs combining base assets and overlay assets", async () => {
    await buildCommand({ hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment });

    const outputDir = registryPaths.output;

    // Codex, Pi, and OpenCode read shared skills from ~/.agents/skills, so only the
    // shared output and Claude Code carry them.
    for (const target of ["codex", "pi", "opencode"]) {
      expect(existsSync(join(outputDir, target, "skills", "base-skill"))).toBe(false);
    }

    // OpenCode commands should include both
    expect(existsSync(join(outputDir, "opencode", "commands", "base-cmd.md"))).toBe(true);
    expect(existsSync(join(outputDir, "opencode", "commands", "work-cmd.md"))).toBe(true);

    for (const target of ["agents", "claude-code"]) {
      expect(existsSync(join(outputDir, target, "skills", "base-skill", "SKILL.md"))).toBe(true);
      expect(existsSync(join(outputDir, target, "skills", "work-skill", "SKILL.md"))).toBe(true);
    }
    expect(existsSync(join(outputDir, "pi", "prompts", "work-cmd.md"))).toBe(true);
    expect(existsSync(join(outputDir, "claude-code", "commands", "work-cmd.md"))).toBe(true);

    // Manifest should exist
    expect(existsSync(join(outputDir, "manifest.json"))).toBe(true);
  });

  it("emits the last overlay skill in every harness and notes each conflict", async () => {
    const lastOverlay = join(tempDir, "last-overlay");
    const baseSkill = join(repoRoot, "skills", "base-skill");
    const firstSkill = join(overlayDir, "skills", "base-skill");
    const lastSkill = join(lastOverlay, "skills", "base-skill");
    await Bun.write(join(firstSkill, "SKILL.md"), "---\nname: base-skill\n---\nFirst overlay\n");
    const expected = "---\nname: base-skill\n---\nLast overlay\n";
    await Bun.write(join(lastSkill, "SKILL.md"), expected);
    await Bun.write(join(firstSkill, "first-only.txt"), "must not merge resources");
    registryPaths.overlays = [overlayDir, lastOverlay];
    const messages: string[] = [];
    const logSpy = spyOn(console, "log").mockImplementation((message) => messages.push(String(message)));
    try {
      await buildCommand({ hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment });
    } finally {
      logSpy.mockRestore();
    }
    expect(messages.filter((message) => message.startsWith("NOTE:"))).toEqual([
      `NOTE: Skill "base-skill" conflict: ${firstSkill} replaces ${baseSkill}`,
      `NOTE: Skill "base-skill" conflict: ${lastSkill} replaces ${firstSkill}`,
    ]);
    for (const target of ["agents", "claude-code"]) {
      const outputSkill = join(registryPaths.output, target, "skills", "base-skill");
      expect(await Bun.file(join(outputSkill, "SKILL.md")).text()).toBe(expected);
      expect(await Bun.file(join(outputSkill, "first-only.txt")).exists()).toBe(false);
    }
  });

  it("renders overlay command skills for Codex without changing the source commands", async () => {
    const commandPath = join(overlayDir, "commands", "base-cmd.md");
    const commandContent =
      "---\ndescription: Overlay review\n---\nReview <%- file_path %> in <%- repo_root %>. Keep {{args}} literal.\n";
    await Bun.write(commandPath, commandContent);

    await buildCommand({ hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment });

    const renderedContent = `---\ndescription: Overlay review\n---\nReview ${commandPath} in ${repoRoot}. Keep {{args}} literal.\n`;
    expect(await Bun.file(join(registryPaths.output, "codex/skills/command-base-cmd/SKILL.md")).text()).toBe(
      renderedContent,
    );
    expect(await Bun.file(join(registryPaths.output, "codex/skills/command-base-cmd/agents/openai.yaml")).text()).toBe(
      "policy:\n  allow_implicit_invocation: false\n",
    );
    expect(existsSync(join(registryPaths.output, "codex/prompts"))).toBe(false);

    expect(await Bun.file(commandPath).text()).toBe(commandContent);
    expect(await Bun.file(join(repoRoot, "commands/base-cmd.md")).text()).toBe(
      "---\ndescription: Base command\n---\n# Base Command\n",
    );
  });
  it("merges overlay harness settings into the generated output and changes nothing outside the registry", async () => {
    const claudeConfigDir = join(tempDir, "claude-home");
    const originalClaudeConfigDir = process.env.CLAUDE_CONFIG_DIR;
    process.env.CLAUDE_CONFIG_DIR = claudeConfigDir;
    const claudeConfigText = '{"numStartups":1,"mcpServers":{"local":{"url":"l"}}}\n';
    await Bun.write(join(claudeConfigDir, ".claude.json"), claudeConfigText);
    await Bun.write(
      join(overlayDir, "harnesses", "codex", "config.toml"),
      '[mcp_servers.private]\nurl = "https://mcp.example.invalid/<%- repo_root %>"\n',
    );
    await Bun.write(
      join(overlayDir, "harnesses", "claude-code", "claude.json"),
      '{ "mcpServers": { "private": { "type": "http", "url": "https://mcp.example.invalid" } } }\n',
    );
    const publicCodexConfig = await Bun.file(join(repoRoot, "harnesses", "codex", "config.toml")).text();
    const messages: string[] = [];
    const logSpy = spyOn(console, "log").mockImplementation((message) => messages.push(String(message)));
    try {
      await buildCommand({ hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment });
    } finally {
      logSpy.mockRestore();
      if (originalClaudeConfigDir === undefined) {
        delete process.env.CLAUDE_CONFIG_DIR;
      } else {
        process.env.CLAUDE_CONFIG_DIR = originalClaudeConfigDir;
      }
    }

    const liveCodexConfig = Bun.TOML.parse(await Bun.file(join(registryPaths.output, "codex", "config.toml")).text());
    expect(liveCodexConfig).toMatchObject({
      mcp_servers: { private: { url: `https://mcp.example.invalid/${repoRoot}` } },
    });
    expect(await Bun.file(join(repoRoot, "harnesses", "codex", "config.toml")).text()).toBe(publicCodexConfig);
    expect(await Bun.file(join(claudeConfigDir, ".claude.json")).text()).toBe(claudeConfigText);
    expect(await Bun.file(join(registryPaths.output, "claude-code", "claude.json")).json()).toEqual({
      mcpServers: { private: { type: "http", url: "https://mcp.example.invalid" } },
    });
    const manifest = await readGeneratedOutputManifest(registryPaths.output);
    expect(manifest?.syncedFilePaths).not.toContain("claude-code/claude.json");
    expect(manifest?.syncedFilePaths).toContain("codex/config.toml");
    expect(messages).toContain(
      `   ↳ overlay settings for codex/config.toml: ${join(overlayDir, "harnesses", "codex", "config.toml")}`,
    );
  });

  it("layers tool overlays between the registry and private overlays", async () => {
    const toolDir = join(repoRoot, "tools", "example-tool");
    await Bun.write(join(toolDir, "skills", "tool-skill", "SKILL.md"), "---\nname: tool-skill\n---\n# Tool Skill\n");
    await Bun.write(join(toolDir, "commands", "tool-cmd.md"), "---\ndescription: Tool command\n---\n# Tool\n");
    await Bun.write(join(toolDir, "skills", "work-skill", "SKILL.md"), "---\nname: work-skill\n---\n# Tool copy\n");
    const publicSettings = await Bun.file(join(repoRoot, "harnesses", "claude-code", "settings.json")).json();
    const toolHook = { hooks: [{ type: "command", command: "tool-hook <%- file_dir %>" }] };
    await Bun.write(
      join(toolDir, "harnesses", "claude-code", "settings.json"),
      `${JSON.stringify({ hooks: { PreToolUse: [toolHook] } })}\n`,
    );
    registryPaths.tools = [toolDir];
    const messages: string[] = [];
    const logSpy = spyOn(console, "log").mockImplementation((message) => messages.push(String(message)));
    try {
      await buildCommand({ hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment });
    } finally {
      logSpy.mockRestore();
    }

    const outputDir = registryPaths.output;
    expect(existsSync(join(outputDir, "claude-code", "skills", "tool-skill", "SKILL.md"))).toBe(true);
    expect(existsSync(join(outputDir, "claude-code", "commands", "tool-cmd.md"))).toBe(true);
    expect(await Bun.file(join(outputDir, "claude-code", "skills", "work-skill", "SKILL.md")).text()).toBe(
      "---\nname: work-skill\n---\n# Work Skill\n",
    );
    const liveSettings = await Bun.file(join(outputDir, "claude-code", "settings.json")).json();
    const renderedToolHook = {
      hooks: [{ type: "command", command: `tool-hook ${join(toolDir, "harnesses", "claude-code")}` }],
    };
    expect(liveSettings.hooks.PreToolUse).toEqual([...(publicSettings.hooks?.PreToolUse ?? []), renderedToolHook]);
    expect(liveSettings.hooks.Stop).toEqual(publicSettings.hooks?.Stop);
    expect(messages).toContain(`🧰 Using tool overlay: ${toolDir}`);
    expect(await Bun.file(join(repoRoot, "harnesses", "claude-code", "settings.json")).json()).toEqual(publicSettings);
  });

  it("removes the Aerospace notification hooks and scripts when its tool overlay is disabled", async () => {
    const toolsDir = join(repoRoot, "tools");
    const toolDir = join(toolsDir, "aerospace-sidebar");
    await cp(join(REPOSITORY_ROOT, "tools", ".aerospace-sidebar"), toolDir, { recursive: true });
    registryPaths.tools = listToolOverlays(toolsDir);

    const options = { hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment };
    const claudeSettings = Bun.file(join(registryPaths.output, "claude-code", "settings.json"));
    const codexSettings = Bun.file(join(registryPaths.output, "codex", "config.toml"));
    const hooksDir = join(registryPaths.output, "claude-code", "hooks");
    const hookPath = join(hooksDir, "turnNotification.ts");
    const helperPath = join(hooksDir, "readT3Thread.ts");

    await buildCommand(options);
    expect((await claudeSettings.json()).hooks.Stop[0].hooks[0].command).toEndWith('turnNotification.ts" claude');
    expect(Bun.TOML.parse(await codexSettings.text())).toMatchObject(
      Bun.TOML.parse(await Bun.file(join(toolDir, "harnesses", "codex", "config.toml")).text()),
    );
    expect(existsSync(hookPath)).toBe(true);
    expect(existsSync(helperPath)).toBe(true);

    await rename(toolDir, join(toolsDir, ".aerospace-sidebar"));
    registryPaths.tools = listToolOverlays(toolsDir);
    await buildCommand(options);
    expect((await claudeSettings.json()).hooks?.Stop).toBeUndefined();
    expect(Bun.TOML.parse(await codexSettings.text())).not.toHaveProperty("hooks.Stop");
    expect(existsSync(hookPath)).toBe(false);
    expect(existsSync(helperPath)).toBe(false);
  });

  it("fails before changing outputs when an overlay harness file layers no synced settings file", async () => {
    const strayPath = join(overlayDir, "harnesses", "codex", "rules", "extra.rules");
    await Bun.write(strayPath, "rule\n");

    await expect(
      buildCommand({ hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment }),
    ).rejects.toThrow(`Overlay harness files must layer a synced settings file`);
    expect(existsSync(join(registryPaths.output, "manifest.json"))).toBe(false);
  });

  it("enforces the 24,000-byte gate on rendered Antigravity AGENTS.md including injected sections", async () => {
    const options = { hasAutoConfirm: true, registryPaths, loadShellEnvironment: loadTestShellEnvironment };
    await Bun.write(registryPaths.systemPrompt, "a".repeat(23_980) + "\n");
    await Bun.write(
      join(overlayDir, "injectors", "extra.ts"),
      `
      let calls = 0;
      export default {
        connect: () => ({}),
        refresh: async () => "x".repeat(++calls === 1 ? 17 : 18),
        render: (text) => String(text),
      };
      `,
    );

    // 23981 + "\n" (1) + 17 + "\n" (1) = 24000 bytes -> passes
    await buildCommand({ ...options, refresh: ["extra"] });
    expect((await Bun.file(join(registryPaths.output, "antigravity/AGENTS.md")).bytes()).byteLength).toBe(24_000);

    // Pushing one byte over via injected section fails before updating .output/
    await expect(buildCommand({ ...options, refresh: ["extra"] })).rejects.toThrow(
      "Rendered Antigravity AGENTS.md is 24001 bytes, exceeding the 24,000-byte limit.",
    );
    expect((await Bun.file(join(registryPaths.output, "antigravity/AGENTS.md")).bytes()).byteLength).toBe(24_000);
  });
});
