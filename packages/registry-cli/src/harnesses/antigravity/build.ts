import { existsSync } from "fs";
import { mkdir, readFile, readdir, writeFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

import { getErrorCode } from "../../lib/getErrorCode";
import type { IBootstrapTarget, IHarnessBuildContext, IUnifiedHarnessPlugin } from "../../lib/harnessBuild";
import { logHarnessSkillOverrides } from "../../lib/logHarnessSkillOverrides";
import { stageCommandSkills } from "../../lib/stageCommandSkills";
import { injectDisableModelInvocation } from "../../lib/userSkillUtils";

// The output mirrors Antigravity's global customization folder, `~/.gemini/config`,
// which the Antigravity CLI, app, and IDE read. The folder also holds runtime state
// (`projects/`, `.migrated`), so bootstrap links only the managed entries into it.
const ANTIGRAVITY_OUTPUT_DIR_NAME = "antigravity";
// Antigravity loads `~/.gemini/config/AGENTS.md` as a global rule.
const RULES_FILE_NAME = "AGENTS.md";
const SKILLS_DIR_NAME = "skills";
// `agy mcp add` rewrites this file by renaming a new copy over it, which replaces a
// symlink with a regular file. Bootstrap therefore writes its `mcpServers` entries into
// the live file instead of linking it, keeping servers added with `agy mcp add`.
const MCP_CONFIG_FILE_NAME = "mcp_config.json";
// MCP server fields that can hold credentials `agy mcp add --header/--env` stores.
const MCP_SERVER_LIVE_ONLY_KEYS = ["headers", "env"];
// Antigravity's global hooks file maps hook names to their events. Other tools, such as
// Orca, write their own named entries into it, so bootstrap writes the registry's named
// entries there, as it does MCP servers, rather than linking the file.
const HOOKS_FILE_NAME = "hooks.json";

// T3 Code runs Antigravity as `agy acp --gemini-dir <provider folder>`, one private folder per
// provider instance under `${T3CODE_HOME:-~/.t3}/<userdata|dev>/providers/antigravity/`. That
// session reads its rule, MCP servers and hooks from the folder's `config/`, where T3 links only
// `skills` from `~/.gemini/config`, so bootstrap links these entries there too.
const T3_STATE_DIR_NAMES = ["userdata", "dev"];
const T3_SHARED_ENTRY_NAMES = [RULES_FILE_NAME, MCP_CONFIG_FILE_NAME, HOOKS_FILE_NAME];

function getConfigDir(): string {
  return join(homedir(), ".gemini", "config");
}

async function getT3ProviderDirs(): Promise<string[]> {
  const t3Home = process.env.T3CODE_HOME?.trim() || join(homedir(), ".t3");
  const providerDirs: string[] = [];
  for (const stateDirName of T3_STATE_DIR_NAMES) {
    const providersDir = join(t3Home, stateDirName, "providers", "antigravity");
    const entries = await readdir(providersDir, { withFileTypes: true }).catch((error: unknown) => {
      if (getErrorCode(error) === "ENOENT") return [];
      throw error;
    });
    for (const entry of entries) {
      if (entry.isDirectory()) providerDirs.push(join(providersDir, entry.name));
    }
  }
  return providerDirs.sort();
}

// Antigravity turns every skill into a slash command and honors
// `disable-model-invocation`, so registry commands ship as skills only the user invokes.
async function finishCommandSkill(skillDir: string): Promise<void> {
  const skillFilePath = join(skillDir, "SKILL.md");
  await writeFile(skillFilePath, injectDisableModelInvocation(await readFile(skillFilePath, "utf-8")), "utf-8");
}

// Stages a settings file whose entries bootstrap writes into the live file of the same name.
async function stageEntriesFile(
  context: IHarnessBuildContext,
  antigravityOutputDir: string,
  fileName: string,
): Promise<void> {
  const sourcePath = join(context.harnessDir, fileName);
  if (!existsSync(sourcePath)) {
    return;
  }

  const stagedPath = join(antigravityOutputDir, fileName);
  await context.buildSupport.stageSourcePath(sourcePath, stagedPath);
  context.buildSupport.syncSettingsFile(stagedPath, { shouldLinkIntoHome: false });
}

async function buildOutput(context: IHarnessBuildContext): Promise<void> {
  const antigravityOutputDir = join(context.outputDir, ANTIGRAVITY_OUTPUT_DIR_NAME);
  const skillsDir = join(antigravityOutputDir, SKILLS_DIR_NAME);

  await mkdir(skillsDir, { recursive: true });
  await context.buildSupport.stageSourcePath(context.systemPromptPath, join(antigravityOutputDir, RULES_FILE_NAME));
  await stageEntriesFile(context, antigravityOutputDir, MCP_CONFIG_FILE_NAME);
  await stageEntriesFile(context, antigravityOutputDir, HOOKS_FILE_NAME);

  // Antigravity reads neither `~/.agents/skills` nor `~/.claude/skills`, so its output
  // carries every registry skill. Harness skills stage first and win name collisions.
  await context.buildSupport.stageHarnessSkills(context, skillsDir);
  await context.buildSupport.stageRegistryAssets(context, { skillsDir });
  await stageCommandSkills(context, skillsDir, "Antigravity", finishCommandSkill);

  await logHarnessSkillOverrides(context, ANTIGRAVITY_OUTPUT_DIR_NAME);
}

async function getBootstrapTargets(outputDir: string): Promise<IBootstrapTarget[]> {
  const sourcePath = join(outputDir, ANTIGRAVITY_OUTPUT_DIR_NAME);
  const configDir = getConfigDir();
  return [
    {
      kind: "home",
      sourcePath,
      targetPath: configDir,
      description: "Antigravity config",
    },
    {
      kind: "entries",
      sourcePath: join(sourcePath, MCP_CONFIG_FILE_NAME),
      targetPath: join(configDir, MCP_CONFIG_FILE_NAME),
      description: "Antigravity MCP servers",
      tables: [["mcpServers"]],
      liveOnlyEntryKeys: MCP_SERVER_LIVE_ONLY_KEYS,
    },
    {
      kind: "entries",
      sourcePath: join(sourcePath, HOOKS_FILE_NAME),
      targetPath: join(configDir, HOOKS_FILE_NAME),
      description: "Antigravity hooks",
      // Hook names are the file's top-level keys.
      tables: [[]],
      liveOnlyEntryKeys: [],
    },
    // Links to the live files rather than the output, so the entries applied above and
    // later edits made with `agy` reach T3-hosted sessions as well.
    ...(await getT3ProviderDirs()).flatMap((providerDir) =>
      T3_SHARED_ENTRY_NAMES.map((entryName): IBootstrapTarget => ({
        kind: "link",
        sourcePath: join(configDir, entryName),
        targetPath: join(providerDir, "config", entryName),
        description: `Antigravity ${entryName} for T3 Code`,
        keepExistingContent: true,
      })),
    ),
  ];
}

const plugin: IUnifiedHarnessPlugin = {
  target: ANTIGRAVITY_OUTPUT_DIR_NAME,
  buildOutput,
  getBootstrapTargets,
};

export default plugin;
