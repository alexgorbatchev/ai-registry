import { mkdir } from "fs/promises";
import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";

import {
  assertNoSharedSkillCollisions,
  type IBootstrapTarget,
  type IHarnessBuildContext,
  type IUnifiedHarnessPlugin,
} from "../../lib/harnessBuild";
import { applySettingsChanges } from "../../lib/settingsSync/applySettingsChanges";
import { stageCommandSkills } from "../../lib/stageCommandSkills";
import { CODEX_TRUSTED_DIRS_ENV, discoverTrustedProjects } from "./discoverTrustedProjects";
import { listUnapprovedHooks } from "./listUnapprovedHooks";

const CODEX_OUTPUT_DIR_NAME = "codex";

const CONFIG_FILE_NAME = "config.toml";
const HOOKS_FILE_NAME = "hooks.json";
const REQUIREMENTS_FILE_NAME = "requirements.toml";
export const CODEX_REQUIREMENTS_PATH_ENV = "AI_REGISTRY_CODEX_REQUIREMENTS_PATH";
const UNIX_SYSTEM_REQUIREMENTS_PATH = "/etc/codex/requirements.toml";

// Codex keys that never reach the registry source: project trust levels (each
// project separately, so generated entries fill in projects Codex has not seen), skill
// toggles, and hook trust hashes keyed by absolute local paths; entries Codex and the
// ChatGPT desktop app point at machine-local binaries and caches (the computer-use
// `notify` hook, the bundled and primary-runtime marketplaces, and the app's REPL MCP
// servers); acknowledgement notices and notice counters Codex stamps itself; and MCP
// server fields that can hold credentials.
const CODEX_LIVE_ONLY_KEY_PATHS = [
  ["projects", "*"],
  ["notice"],
  ["skills", "config"],
  ["hooks", "state"],
  ["notify"],
  ["marketplaces", "openai-bundled"],
  ["marketplaces", "openai-primary-runtime"],
  ["mcp_servers", "node_repl"],
  ["mcp_servers", "cua_repl"],
  ["tui", "model_availability_nux"],
  ["mcp_servers", "*", "env"],
  ["mcp_servers", "*", "http_headers"],
];

// The desktop app registers `node_repl` with a stdio `command` or an HTTP `url`. The
// registry only adds its trusted services to a server the app wrote, because an entry
// without a transport stops Codex from starting on hosts without the app.
const CODEX_SOURCE_JSON_OBJECTS = [
  {
    keyPath: ["mcp_servers", "node_repl", "env", "NODE_REPL_TRUSTED_SERVICES"],
    ownerTableKeyPath: ["mcp_servers", "node_repl"],
    ownerTableKeys: ["command", "url"],
  },
];

// Marks every git checkout under the folders listed in the environment as trusted.
// `projects` is live-only, so these machine-specific paths reach the live file
// but never the registry source.
async function trustListedProjects(context: IHarnessBuildContext, configPath: string): Promise<void> {
  const trustedProjects = await discoverTrustedProjects(
    process.env[CODEX_TRUSTED_DIRS_ENV] ?? "",
    context.templateContext.repo_root,
  );
  if (trustedProjects.length === 0) {
    return;
  }

  const configText = await Bun.file(configPath).text();
  const trustChanges = trustedProjects.map((projectDir) => ({
    keyPath: ["projects", projectDir, "trust_level"],
    value: "trusted",
  }));
  await Bun.write(configPath, applySettingsChanges(configText, trustChanges, configPath));
  (context.log ?? console.log)(
    `   ↳ codex trusted projects (${trustedProjects.length}) from ${CODEX_TRUSTED_DIRS_ENV}`,
  );
}

// Codex saves `/model`, MCP, and feature changes into this file; the build syncs
// them back into `harnesses/codex/config.toml`.
async function stageCodexConfig(context: IHarnessBuildContext, codexOutputDir: string): Promise<void> {
  const sourceConfigPath = join(context.harnessDir, CONFIG_FILE_NAME);
  if (!existsSync(sourceConfigPath)) {
    throw new Error(`Codex harness config does not exist: ${sourceConfigPath}`);
  }

  const configPath = join(codexOutputDir, CONFIG_FILE_NAME);
  await context.buildSupport.stageSourcePath(sourceConfigPath, configPath);
  await trustListedProjects(context, configPath);
  context.buildSupport.syncSettingsFile(configPath, {
    liveOnlyKeyPaths: CODEX_LIVE_ONLY_KEY_PATHS,
    sourceJsonObjects: CODEX_SOURCE_JSON_OBJECTS,
  });
}

// Codex loads user hooks from this file as well as from `config.toml`, and hook
// installers write here. Syncing it makes an installer's hooks show up as a
// registry source change instead of running unseen.
async function stageCodexHooks(context: IHarnessBuildContext, codexOutputDir: string): Promise<void> {
  const sourceHooksPath = join(context.harnessDir, HOOKS_FILE_NAME);
  if (!existsSync(sourceHooksPath)) {
    return;
  }

  const hooksPath = join(codexOutputDir, HOOKS_FILE_NAME);
  await context.buildSupport.stageSourcePath(sourceHooksPath, hooksPath);
  context.buildSupport.syncSettingsFile(hooksPath);
}

// Codex loads system-managed hooks from `/etc/codex/requirements.toml` without
// per-machine `/hooks` approval. Staging it with `shouldLinkIntoHome: false` merges
// tool-overlay `requirements.toml` layers without symlinking it into `~/.codex`.
async function stageCodexRequirements(context: IHarnessBuildContext, codexOutputDir: string): Promise<void> {
  const sourceRequirementsPath = join(context.harnessDir, REQUIREMENTS_FILE_NAME);
  if (!existsSync(sourceRequirementsPath)) {
    return;
  }

  const requirementsPath = join(codexOutputDir, REQUIREMENTS_FILE_NAME);
  await context.buildSupport.stageSourcePath(sourceRequirementsPath, requirementsPath);
  context.buildSupport.syncSettingsFile(requirementsPath, { shouldLinkIntoHome: false });
}

async function stageHarnessRules(context: IHarnessBuildContext, codexOutputDir: string): Promise<void> {
  const harnessRulesDir = join(context.harnessDir, "rules");
  if (!existsSync(harnessRulesDir)) {
    return;
  }

  await context.buildSupport.stageSourceDirectory(harnessRulesDir, join(codexOutputDir, "rules"));
}

// Commands become native skills that only explicit invocation can load.
async function finishCommandSkill(skillDir: string): Promise<void> {
  await mkdir(join(skillDir, "agents"), { recursive: true });
  await Bun.write(join(skillDir, "agents", "openai.yaml"), "policy:\n  allow_implicit_invocation: false\n");
}

async function buildOutput(context: IHarnessBuildContext): Promise<void> {
  const codexOutputDir = join(context.outputDir, CODEX_OUTPUT_DIR_NAME);
  const skillsDir = join(codexOutputDir, "skills");

  await mkdir(skillsDir, { recursive: true });
  await context.buildSupport.stageSourcePath(context.systemPromptPath, join(codexOutputDir, "AGENTS.md"));
  await stageCodexConfig(context, codexOutputDir);
  await stageCodexHooks(context, codexOutputDir);
  await stageCodexRequirements(context, codexOutputDir);
  await stageHarnessRules(context, codexOutputDir);
  await context.buildSupport.stageHarnessSkills(context, skillsDir);
  await stageCommandSkills(context, skillsDir, "Codex", finishCommandSkill);
  await assertNoSharedSkillCollisions(context, skillsDir, "codex");
}

function getCodexHome(): string {
  return process.env.CODEX_HOME?.trim() || join(homedir(), ".codex");
}

function getRequirementsTarget(): { targetPath: string; requiresRoot: boolean } | null {
  const override = process.env[CODEX_REQUIREMENTS_PATH_ENV]?.trim();
  if (override) {
    return { targetPath: override, requiresRoot: false };
  }
  if (process.platform === "win32") {
    return null;
  }
  return { targetPath: UNIX_SYSTEM_REQUIREMENTS_PATH, requiresRoot: true };
}

async function getBootstrapTargets(outputDir: string): Promise<IBootstrapTarget[]> {
  const codexOutputDir = join(outputDir, CODEX_OUTPUT_DIR_NAME);
  const targets: IBootstrapTarget[] = [
    {
      kind: "home",
      sourcePath: codexOutputDir,
      targetPath: getCodexHome(),
      description: "Codex home",
    },
  ];
  const requirementsSourcePath = join(codexOutputDir, REQUIREMENTS_FILE_NAME);
  const requirementsTarget = getRequirementsTarget();
  if (existsSync(requirementsSourcePath) && requirementsTarget !== null) {
    targets.push({
      kind: "managed-file",
      sourcePath: requirementsSourcePath,
      targetPath: requirementsTarget.targetPath,
      description: "Codex managed requirements",
      requiresRoot: requirementsTarget.requiresRoot,
    });
  }
  return targets;
}

const plugin: IUnifiedHarnessPlugin = {
  target: CODEX_OUTPUT_DIR_NAME,
  buildOutput,
  getBootstrapTargets,
  // Codex skips a user hook until it is approved, so bootstrap names the ones still waiting.
  reportAfterBootstrap: () => listUnapprovedHooks({ codexHome: getCodexHome() }),
};

export default plugin;
