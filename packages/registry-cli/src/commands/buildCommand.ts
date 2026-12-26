import { existsSync } from "fs";
import { lstat, chmod, mkdir, mkdtemp, rename, rm, writeFile } from "fs/promises";
import { basename, dirname, join, relative, sep } from "path";
import { hostname } from "node:os";

import { getRegistryPaths, type IRegistryPaths } from "../lib/getRegistryPaths";
import {
  type IBuildSupport,
  type IRegistryAssets,
  type IUnifiedHarnessPlugin,
  applyTemplateVariables,
  applyTemplateVariablesToGeneratedOutput,
  stageSourceDirectory,
  stageSourcePath,
  mergeDirectory,
  stageHarnessSkills,
  stageRegistryAssets,
  writeBinScript,
} from "../lib/harnessBuild";
import { resolveOverlaySettingsLayers } from "../lib/resolveOverlaySettingsLayers";
import { resolveRegistryAssets } from "../lib/resolveRegistryAssets";
import { createTemplateEnvironment, type ILoadShellEnvironment } from "../lib/createTemplateEnvironment";
import {
  collectGeneratedOutputEntries,
  createGeneratedOutputManifest,
  GENERATED_OUTPUT_MANIFEST_NAME,
  getGeneratedOutputDrift,
  LEGACY_GENERATED_OUTPUT_MANIFEST_NAME,
  type IGeneratedOutputDrift,
  type IGeneratedOutputManifest,
  type IGeneratedOutputManifestEntry,
  type IUnmanagedOutputPaths,
  syncManagedGeneratedOutputs,
} from "../lib/generatedOutputUtils";
import { isOutputRenderedFor, isSettingsStateFor } from "../lib/outputCheckoutRoot";
import { readGeneratedOutputManifest } from "../lib/readGeneratedOutputManifest";
import { reverseTemplateContent } from "../lib/reverseTemplateContent";
import { discoverInjectors, injectSystemSections } from "../lib/systemInjectors";
import { isUserSkillPath, removeDisableModelInvocation, updateSkillName } from "../lib/userSkillUtils";
import { resolveBuildHostname } from "../lib/resolveBuildHostname";
import { parseSkillName } from "../lib/resolveSkillVariant";
import { createSettingsSyncRegistry } from "../lib/settingsSync/createSettingsSyncRegistry";
import { createGitSettingsSourceRepository } from "../lib/settingsSync/createGitSettingsSourceRepository";
import {
  type ISyncSettingsFilesOptions,
  syncSettingsFiles,
  validateStagedSettingsFiles,
} from "../lib/settingsSync/syncSettingsFiles";

// Statically import harness plugins
import agentsPlugin from "../harnesses/agents/build";
import antigravityPlugin from "../harnesses/antigravity/build";
import claudeCodePlugin from "../harnesses/claude-code/build";
import codexPlugin from "../harnesses/codex/build";
import opencodePlugin from "../harnesses/opencode/build";
import piPlugin from "../harnesses/pi/build";

const unifiedHarnessPlugins: IUnifiedHarnessPlugin[] = [
  claudeCodePlugin,
  codexPlugin,
  opencodePlugin,
  piPlugin,
  antigravityPlugin,
  agentsPlugin,
];

export async function syncBackModifiedFiles(
  drift: IGeneratedOutputDrift[],
  outputDir: string,
  nextOutputDir: string,
  sourcePathByOutputPath: Map<string, string>,
  templateContext: Record<string, string>,
  previousSourcePaths: Record<string, string> = {},
  previousEntries: Record<string, IGeneratedOutputManifestEntry> = {},
  previousSourceChecksums: Record<string, string> = {},
  saveSource: (path: string, content: string, originalContent: string) => Promise<void> = saveRecoveredSource,
  canRecoverEdits = true,
  previousSuffixes: Record<string, string> = {},
): Promise<boolean> {
  const stagedEntries = await collectGeneratedOutputEntries(nextOutputDir);
  const recoveryBySource = new Map<string, IGeneratedEditRecovery>();
  for (const entry of drift) {
    if (entry.reason !== "modified") continue;
    const nextOutputPath = join(nextOutputDir, entry.path);
    const previousSource = previousSourcePaths[entry.path];
    const nextSource = sourcePathByOutputPath.get(nextOutputPath);
    if (previousSource !== undefined && previousSource !== nextSource) {
      throw new Error(
        `Cannot sync generated edits for ${entry.path}: the selected skill source changed from ${previousSource} to ${nextSource ?? "none"}. Rebuild with the original hostname and overlay, or preserve the edits manually.`,
      );
    }
    if (!nextSource) {
      throw new Error(
        `Cannot recover ${entry.path}: no mapped source. Preserve the generated edit and resolve its source mapping before retrying.`,
      );
    }
    const modifiedOutputPath = join(outputDir, entry.path);
    const filePaths = [nextSource, nextOutputPath, modifiedOutputPath];
    for (const path of filePaths) {
      if (!(await lstat(path)).isFile()) {
        throw new Error(
          `Cannot recover ${entry.path}: ${path} is not a regular file. Preserve both versions and resolve the file type before retrying.`,
        );
      }
    }
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const originalSource = decoder.decode(await Bun.file(nextSource).bytes());
    const stagedContent = decoder.decode(await Bun.file(nextOutputPath).bytes());
    const generatedContent = decoder.decode(await Bun.file(modifiedOutputPath).bytes());
    const suffix = previousSuffixes[entry.path] ?? "";
    const modifiedContent = generatedContent.slice(0, generatedContent.length - suffix.length);
    if (!generatedContent.endsWith(suffix) || (suffix && modifiedContent.includes(suffix.trim()))) {
      throw new Error(
        `Cannot recover ${entry.path}: a generated section was edited or moved. Restore it before retrying or edit the base prompt directly.`,
      );
    }
    if (modifiedContent === stagedContent) continue;
    {
      let sourceTemplate = originalSource;
      for (const variable of [...Object.keys(templateContext), "file_path", "file_dir"]) {
        sourceTemplate = sourceTemplate.replaceAll(`<%- ${variable} %>`, "");
      }
      if (sourceTemplate.includes("<%")) {
        throw new Error(
          `Cannot sync generated edits for ${entry.path}: edit the EJS template at ${nextSource} directly; expressions, includes, and control flow cannot be reconstructed from rendered output.`,
        );
      }
    }
    const baseline = previousEntries[entry.path];
    const stagedEntry = stagedEntries[entry.path];
    if (baseline?.kind !== "file" || stagedEntry?.kind !== "file") {
      throw new Error(
        `Cannot recover ${entry.path}: no verified file baseline. Preserve the generated edit and restore or reconcile the manifest before retrying.`,
      );
    }
    const expectedChecksum = suffix
      ? new Bun.CryptoHasher("sha256").update(stagedContent + suffix).digest("hex")
      : stagedEntry.checksum;
    if (baseline.checksum !== expectedChecksum) {
      throw new Error(
        `Cannot recover ${entry.path}: source ${nextSource} and generated output both changed. Preserve both versions and reconcile their edits before retrying.`,
      );
    }
    const previousSourceChecksum = previousSourceChecksums[entry.path];
    if (previousSourceChecksum === undefined) {
      throw new Error(
        `Cannot recover ${entry.path}: no source fingerprint in the manifest. Preserve the generated edit and reconcile it into source before establishing a fresh baseline.`,
      );
    }
    const sourceChecksum = new Bun.CryptoHasher("sha256").update(originalSource).digest("hex");
    if (sourceChecksum !== previousSourceChecksum) {
      throw new Error(
        `Cannot recover ${entry.path}: source ${nextSource} changed since generation. Preserve both versions and reconcile their edits before retrying.`,
      );
    }
    const context: Record<string, string> = {
      ...templateContext,
      file_path: nextSource,
      file_dir: dirname(nextSource),
    };
    const reverseContent = (content: string, variables: Record<string, string> = context): string => {
      let recovered = reverseTemplateContent(content, variables);
      // User skills and commands packaged as skills carry an injected
      // `disable-model-invocation` that their sources do not hold.
      const isCommandSkill = basename(entry.path) === "SKILL.md" && !nextSource.endsWith("SKILL.md");
      if ((isUserSkillPath(nextSource) && nextSource.endsWith("SKILL.md")) || isCommandSkill) {
        recovered = removeDisableModelInvocation(recovered);
      }
      const originalSkillName = nextSource.endsWith("SKILL.md") ? parseSkillName(originalSource) : null;
      if (originalSkillName !== null) {
        recovered = updateSkillName(recovered, originalSkillName);
      }
      return recovered;
    };
    const originalVariables = Object.fromEntries(
      Object.entries(context).filter(([name]) => originalSource.includes(`<%- ${name} %>`)),
    );
    if (
      originalSource.includes("\0") ||
      modifiedContent.includes("\0") ||
      reverseContent(stagedContent, originalVariables) !== originalSource
    ) {
      throw new Error(
        `Cannot recover ${entry.path}: generated transformations cannot be reversed exactly into ${nextSource}. Preserve both versions and edit the source directly.`,
      );
    }
    const recoveredContent = reverseContent(modifiedContent);
    const previousRecovery = recoveryBySource.get(nextSource);
    if (previousRecovery && previousRecovery.recoveredContent !== recoveredContent) {
      throw new Error(
        `Cannot recover ${entry.path}: harness copies ${previousRecovery.outputPath} and ${entry.path} contain conflicting edits for ${nextSource}. Preserve both copies and reconcile them before retrying.`,
      );
    }
    recoveryBySource.set(nextSource, {
      sourcePath: nextSource,
      originalSource,
      recoveredContent,
      outputPath: entry.path,
    });
  }
  if (recoveryBySource.size > 0 && !canRecoverEdits) {
    throw new Error(
      "Generated files changed again during regeneration. Output application is suspended; preserve the edits and retry after reconciliation.",
    );
  }
  for (const recovery of recoveryBySource.values()) {
    if ((await Bun.file(recovery.sourcePath).text()) !== recovery.originalSource) {
      throw new Error(
        `Cannot recover ${recovery.outputPath}: source ${recovery.sourcePath} changed during recovery. Preserve both versions and retry after reconciliation.`,
      );
    }
    try {
      await saveSource(recovery.sourcePath, recovery.recoveredContent, recovery.originalSource);
    } catch (error) {
      throw new Error(
        `Cannot save recovered edit for ${recovery.outputPath} to ${recovery.sourcePath}; generated output is preserved. Resolve the save failure before retrying.`,
        { cause: error },
      );
    }
  }
  return recoveryBySource.size > 0;
}

interface IGeneratedEditRecovery {
  sourcePath: string;
  originalSource: string;
  recoveredContent: string;
  outputPath: string;
}

async function saveRecoveredSource(sourcePath: string, content: string, originalContent: string): Promise<void> {
  const scratchDir = join(dirname(sourcePath), ".tmp");
  await mkdir(scratchDir, { recursive: true });
  const recoveryDir = await mkdtemp(join(scratchDir, "generated-edit-"));
  const recoveryPath = join(recoveryDir, "source");
  try {
    await Bun.write(recoveryPath, content);
    const sourceStat = await lstat(sourcePath);
    if (!sourceStat.isFile() || (await Bun.file(sourcePath).text()) !== originalContent) {
      throw new Error(`Source changed while preparing recovery: ${sourcePath}`);
    }
    await chmod(recoveryPath, sourceStat.mode);
    await rename(recoveryPath, sourcePath);
  } finally {
    await rm(recoveryDir, { recursive: true, force: true });
  }
}

export async function assertGeneratedOutputsAreSafeToReplace(
  manifest: IGeneratedOutputManifest | null,
  outputDir: string,
  nextOutputDir: string,
  sourcePathByOutputPath: Map<string, string>,
  templateContext: Record<string, string>,
  unmanagedPaths: IUnmanagedOutputPaths,
  canRecoverEdits = true,
): Promise<boolean> {
  if (!manifest) {
    return false;
  }

  const currentEntries = await collectGeneratedOutputEntries(outputDir, unmanagedPaths);
  const drift = getGeneratedOutputDrift(manifest, currentEntries, unmanagedPaths).filter(({ path, reason }) => {
    const pending = manifest.pendingSystemPrompts?.[path];
    if (!pending || reason !== "modified") return true;
    const current = currentEntries[path];
    if (current.kind === "file" && current.checksum === pending) return false;
    throw new Error(
      `Cannot recover ${path}: prompt edited during an interrupted refresh. Preserve its edits and restore the generated copy before retrying.`,
    );
  });
  return syncBackModifiedFiles(
    drift,
    outputDir,
    nextOutputDir,
    sourcePathByOutputPath,
    templateContext,
    manifest.sourcePaths,
    manifest.entries,
    manifest.sourceChecksums,
    undefined,
    canRecoverEdits,
    manifest.systemPromptSuffixes,
  );
}

async function saveManifest(outputDir: string, stagingDir: string, manifest: IGeneratedOutputManifest): Promise<void> {
  const staged = join(stagingDir, GENERATED_OUTPUT_MANIFEST_NAME);
  await writeFile(staged, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
  await rename(staged, join(outputDir, GENERATED_OUTPUT_MANIFEST_NAME));
}

async function writeGeneratedOutputManifest(
  outputDir: string,
  managedEntries: Record<string, IGeneratedOutputManifestEntry>,
  sourcePathByOutputPath: Map<string, string>,
  stagingDir: string,
  sourceChecksums: Map<string, string>,
  syncedFilePaths: readonly string[],
  root: string,
  systemPromptSuffixes: Record<string, string>,
): Promise<void> {
  const manifest = createGeneratedOutputManifest(managedEntries);
  if (Object.keys(systemPromptSuffixes).length) manifest.systemPromptSuffixes = systemPromptSuffixes;
  manifest.root = root;
  manifest.syncedFilePaths = [...syncedFilePaths].sort();
  const sourcePaths: Record<string, string> = Object.fromEntries(
    [...sourcePathByOutputPath]
      .map(([outputPath, sourcePath]) => [relative(stagingDir, outputPath).replaceAll("\\", "/"), sourcePath])
      .filter(([outputPath]) => managedEntries[outputPath]?.kind === "file"),
  );
  manifest.sourcePaths = sourcePaths;
  manifest.sourceChecksums = Object.fromEntries(
    Object.entries(sourcePaths).flatMap(([path, sourcePath]) => {
      const checksum = sourceChecksums.get(sourcePath);
      return checksum === undefined ? [] : [[path, checksum]];
    }),
  );

  await saveManifest(outputDir, stagingDir, manifest);
  await rm(join(outputDir, LEGACY_GENERATED_OUTPUT_MANIFEST_NAME), { force: true });
}

export async function buildCommand(options: IBuildOptions): Promise<void> {
  await buildOutputs(options, true);
}

interface IBuildOptions {
  hasAutoConfirm: boolean;
  registryPaths?: IRegistryPaths;
  loadShellEnvironment?: ILoadShellEnvironment;
  refresh?: string[];
  scheduled?: boolean;
}

async function buildOutputs(options: IBuildOptions, canRecoverEdits: boolean): Promise<void> {
  const manualRefresh = options.refresh !== undefined && !options.scheduled;
  const log = manualRefresh ? () => undefined : console.log;
  log("🚀 Building Unified Agent Outputs...");
  const buildHostname = resolveBuildHostname(process.env.AI_REGISTRY_HOSTNAME, hostname());
  const { root, tools, overlays, output, harnesses, skills, commands, systemPrompt, temp, state } =
    options.registryPaths ?? getRegistryPaths(log);
  // Tool overlays layer first so private overlays can still override them.
  const layeredOverlays = [...tools, ...overlays];
  const injectorPaths = await discoverInjectors(layeredOverlays, options.refresh);

  const GENERATED_OUTPUT_STAGING_DIR = join(temp, "generated-output-staging");
  const TEMPLATE_CONTEXT = {
    repo_root: root,
    overlay_dir: overlays.at(-1) ?? "",
    skills_dir: skills,
    commands_dir: commands,
    output_dir: output,
  } as const;

  for (const tool of tools) {
    log(`🧰 Using tool overlay: ${tool}`);
  }
  for (const overlay of overlays) {
    log(`📦 Using overlay: ${overlay}`);
  }

  log();

  const existingManifest = await readGeneratedOutputManifest(output);

  await rm(GENERATED_OUTPUT_STAGING_DIR, { recursive: true, force: true });
  await mkdir(GENERATED_OUTPUT_STAGING_DIR, { recursive: true });
  const sourceChecksums = new Map<string, string>();
  const sourcePathByOutputPath = Object.assign(new Map<string, string>(), { sourceChecksums });
  const settingsSyncRegistry = createSettingsSyncRegistry(GENERATED_OUTPUT_STAGING_DIR);

  const wrappedBuildSupport: IBuildSupport = {
    stageSourceDirectory: (sourceDir, targetDir) => {
      return stageSourceDirectory(sourceDir, targetDir, sourcePathByOutputPath, buildHostname);
    },
    stageSourcePath: (sourcePath, targetPath) => {
      return stageSourcePath(sourcePath, targetPath, sourcePathByOutputPath, buildHostname);
    },
    mergeDirectory: (sourceDir, destinationDir, options) => {
      return mergeDirectory(sourceDir, destinationDir, options, sourcePathByOutputPath);
    },
    stageHarnessSkills,
    stageRegistryAssets,
    writeBinScript,
    syncSettingsFile: settingsSyncRegistry.syncSettingsFile,
  };

  const overlaySkillsDirs = layeredOverlays.map((overlay) => join(overlay, "skills"));
  const overlayCommandsDirs = layeredOverlays.map((overlay) => join(overlay, "commands"));
  const [resolvedSkills, resolvedCommands] = await Promise.all([
    resolveRegistryAssets(skills, overlaySkillsDirs),
    resolveRegistryAssets(commands, overlayCommandsDirs),
  ]);

  for (const conflict of resolvedSkills.conflicts) {
    log(`NOTE: Skill "${conflict.name}" conflict: ${conflict.selectedSource} replaces ${conflict.previousSource}`);
  }

  const assets: IRegistryAssets = {
    skills: resolvedSkills.names,
    skillSourcePaths: resolvedSkills.sourcePaths,
    userSkillNames: resolvedSkills.userSkillNames,
    commands: resolvedCommands.names,
    commandSourcePaths: resolvedCommands.sourcePaths,
  };

  if (layeredOverlays.length > 0) {
    const isOverlaySource = (sourcePath: string | undefined) =>
      layeredOverlays.some((overlay) => sourcePath?.startsWith(overlay + sep));
    const overlaySkillNames = assets.skills.filter((name) => isOverlaySource(assets.skillSourcePaths[name]));
    const overlayCommandNames = assets.commands.filter((name) => isOverlaySource(assets.commandSourcePaths[name]));
    if (overlaySkillNames.length > 0) {
      log(`   ↳ overlay skills (${overlaySkillNames.length}): ${overlaySkillNames.join(", ")}`);
    }
    if (overlayCommandNames.length > 0) {
      log(`   ↳ overlay commands (${overlayCommandNames.length}): ${overlayCommandNames.join(", ")}`);
    }
  }

  log("🧩 Building harness outputs...");
  for (const unifiedHarnessPlugin of unifiedHarnessPlugins) {
    await unifiedHarnessPlugin.buildOutput({
      log,
      harnessDir: join(harnesses, unifiedHarnessPlugin.target),
      overlayDirs: layeredOverlays,
      outputDir: GENERATED_OUTPUT_STAGING_DIR,
      systemPromptPath: systemPrompt,
      assets,
      templateContext: TEMPLATE_CONTEXT,
      buildSupport: wrappedBuildSupport,
    });
  }

  const templateEnvironment = createTemplateEnvironment(process.env, options.loadShellEnvironment);
  await applyTemplateVariablesToGeneratedOutput(
    GENERATED_OUTPUT_STAGING_DIR,
    TEMPLATE_CONTEXT,
    sourcePathByOutputPath,
    templateEnvironment,
  );
  log("   ✅ Successfully compiled unified outputs!");

  const syncedSettingsFiles = settingsSyncRegistry.getSyncedSettingsFiles();
  const syncedFilePaths = syncedSettingsFiles.map((file) => file.relativePath);
  // Files bootstrap applies elsewhere, such as Claude Code's MCP servers, are not
  // linked into a harness home.
  const linkedSyncedFilePaths = syncedSettingsFiles
    .filter((file) => file.shouldLinkIntoHome !== false)
    .map((file) => file.relativePath);
  const unmanagedPaths: IUnmanagedOutputPaths = { syncedFilePaths };
  const overlayLayers = await resolveOverlaySettingsLayers({
    harnessesDir: harnesses,
    overlayDirs: layeredOverlays,
    toolDirs: tools,
    syncedSettingsFiles,
    stagingDir: GENERATED_OUTPUT_STAGING_DIR,
    sourcePathByOutputPath,
    renderLayer: (sourcePath, content) =>
      applyTemplateVariables(content, sourcePath, TEMPLATE_CONTEXT, templateEnvironment),
  });
  for (const [relativePath, layers] of overlayLayers) {
    log(`   ↳ overlay settings for ${relativePath}: ${layers.map((layer) => layer.sourcePath).join(", ")}`);
  }

  // An output or merge base rendered for another checkout root (copied into a worktree,
  // or left behind by a moved checkout) holds that root's absolute paths. Nothing from it
  // is written back: its generated edits are not recovered and its settings are kept
  // aside and installed fresh.
  const settingsStateDir = join(state, "settings-sync");
  const currentSourcePaths = new Map(
    [...sourcePathByOutputPath].map(([outputPath, sourcePath]) => [
      relative(GENERATED_OUTPUT_STAGING_DIR, outputPath).replaceAll("\\", "/"),
      sourcePath,
    ]),
  );
  const isSettingsStateOwn = await isSettingsStateFor(settingsStateDir, root);
  const hasLiveSettings = syncedFilePaths.some((path) => existsSync(join(output, path)));
  const isForeignOutput = existingManifest
    ? isOutputRenderedFor(existingManifest, root, currentSourcePaths) === false
    : hasLiveSettings && isSettingsStateOwn !== true;
  if (isForeignOutput) {
    console.warn(
      `⚠️ ${output} was rendered for ${existingManifest?.root ?? "another checkout"}; replacing it without recovering its edits or syncing its settings back.`,
    );
  }
  const settingsSyncOptions: ISyncSettingsFilesOptions = {
    syncedSettingsFiles,
    stagingDir: GENERATED_OUTPUT_STAGING_DIR,
    outputDir: output,
    stateDir: settingsStateDir,
    sourcePathByOutputPath,
    templateContext: TEMPLATE_CONTEXT,
    sourceRepository: createGitSettingsSourceRepository(),
    shouldCommitSourceChanges: process.env.AI_REGISTRY_SETTINGS_AUTO_COMMIT !== "0",
    overlayLayers,
    checkoutRoot: root,
    liveFilesAreForeign: isForeignOutput,
    ignoreBases: isForeignOutput || isSettingsStateOwn === false,
  };
  const settings = await validateStagedSettingsFiles(settingsSyncOptions);
  for (const [sourcePath, checksum] of sourceChecksums) {
    const currentChecksum = new Bun.CryptoHasher("sha256").update(await Bun.file(sourcePath).bytes()).digest("hex");
    if (currentChecksum !== checksum) {
      throw new Error(`Source changed while staging generated outputs: ${sourcePath}`);
    }
  }
  const expectedCurrentEntries = await collectGeneratedOutputEntries(output, unmanagedPaths);

  const hasRecoveredEdits = await assertGeneratedOutputsAreSafeToReplace(
    isForeignOutput ? null : existingManifest,
    output,
    GENERATED_OUTPUT_STAGING_DIR,
    sourcePathByOutputPath,
    TEMPLATE_CONTEXT,
    unmanagedPaths,
    canRecoverEdits,
  );

  if (hasRecoveredEdits) {
    await buildOutputs(options, false);
    return;
  }

  const prompts = [...currentSourcePaths].filter(([, source]) => source === systemPrompt).map(([path]) => path);
  const { suffixes, refreshed, failures } = await injectSystemSections({
    root,
    paths: injectorPaths,
    state,
    stagingDir: GENERATED_OUTPUT_STAGING_DIR,
    prompts,
    settings,
    refresh: options.refresh,
  });
  for (const unifiedHarnessPlugin of unifiedHarnessPlugins) {
    await unifiedHarnessPlugin.validateOutput?.(GENERATED_OUTPUT_STAGING_DIR);
  }
  const nextManagedEntries = await collectGeneratedOutputEntries(GENERATED_OUTPUT_STAGING_DIR, unmanagedPaths);

  // Record both sides of an interrupted refresh before replacing any prompt.
  // On retry, only an exact generated copy may bypass edit recovery.
  if (existingManifest && !isForeignOutput) {
    const pending = { ...existingManifest.pendingSystemPrompts };
    for (const path of prompts) {
      const entry = nextManagedEntries[path];
      if (entry.kind === "file" && suffixes[path] !== existingManifest.systemPromptSuffixes?.[path]) {
        pending[path] = entry.checksum;
      }
    }
    if (Object.keys(pending).length) {
      await saveManifest(output, GENERATED_OUTPUT_STAGING_DIR, { ...existingManifest, pendingSystemPrompts: pending });
    }
  }
  await syncManagedGeneratedOutputs({
    nextEntries: nextManagedEntries,
    nextOutputDir: GENERATED_OUTPUT_STAGING_DIR,
    outputDir: output,
    previousManifest: existingManifest,
    ...unmanagedPaths,
    expectedCurrentEntries,
  });
  await syncSettingsFiles(settingsSyncOptions);
  await writeGeneratedOutputManifest(
    output,
    nextManagedEntries,
    sourcePathByOutputPath,
    GENERATED_OUTPUT_STAGING_DIR,
    sourceChecksums,
    linkedSyncedFilePaths,
    root,
    suffixes,
  );
  await rm(GENERATED_OUTPUT_STAGING_DIR, { recursive: true, force: true });

  if (failures.length) {
    if (manualRefresh) throw new Error(failures.join("\n"));
    for (const warning of failures) console.warn(warning);
  }
  if (manualRefresh || (options.scheduled && refreshed.length && !failures.length)) {
    const count = Object.keys(suffixes).length;
    console.log(
      refreshed.length
        ? `Refreshed ${refreshed.join(", ")}. ${count} system prompt${count === 1 ? " includes" : "s include"} generated sections.`
        : "No system injectors are connected.",
    );
    if (manualRefresh) return;
  }

  console.log("\n🎉 Unified configuration ready!");
  console.log("\nGenerated harness outputs:");
  for (const unifiedHarnessPlugin of unifiedHarnessPlugins) {
    console.log(`  - ${join(output, unifiedHarnessPlugin.target)}`);
  }
  console.log(`  - ${join(output, GENERATED_OUTPUT_MANIFEST_NAME)}`);
  for (const overlay of layeredOverlays) {
    console.log(`  - overlay merged: ${overlay}`);
  }
  console.log("\nTo test OpenCode instantly via CLI, run:");
  console.log(`  XDG_CONFIG_HOME=${join(root, ".output")} opencode\n`);
  console.log("To apply the generated outputs to your machine, run:");
  console.log("  just bootstrap\n");
}
