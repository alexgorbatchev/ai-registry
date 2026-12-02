import { existsSync } from "fs";
import { lstat } from "fs/promises";
import { basename, join, sep } from "path";

import { readToolManifest, resolveToolPath } from "./getRegistryPaths";
import type { IBootstrapTarget } from "./harnessBuild";

type ILinkTarget = Extract<IBootstrapTarget, { kind: "link" }>;

const GLOB_CHARACTERS = /[*?[{]/;

// Resolves a link target whose directories may hold glob patterns, such as
// `~/.host/*/config/settings.json`, to one path per matching existing directory. Path
// segments after the last pattern are appended literally, so a matching folder that
// lacks them still gets the link; the link's own name cannot be a pattern.
export async function expandLinkTarget(targetPath: string): Promise<string[]> {
  const segments = targetPath.split(sep);
  const firstPatternIndex = segments.findIndex((segment) => GLOB_CHARACTERS.test(segment));
  if (firstPatternIndex === -1) return [targetPath];
  if (GLOB_CHARACTERS.test(segments.at(-1) ?? "")) {
    throw new Error(`Link target ${targetPath} must end in a literal name; only its folders can be patterns`);
  }
  const lastPatternIndex =
    segments.length - 1 - [...segments].reverse().findIndex((segment) => GLOB_CHARACTERS.test(segment));
  const baseDir = segments.slice(0, firstPatternIndex).join(sep) || sep;
  if (!existsSync(baseDir)) return [];

  const pattern = new Bun.Glob(segments.slice(firstPatternIndex, lastPatternIndex + 1).join("/"));
  const literalSegments = segments.slice(lastPatternIndex + 1);
  const targetPaths: string[] = [];
  for await (const match of pattern.scan({ cwd: baseDir, onlyFiles: false, dot: true, followSymlinks: false })) {
    const matchedPath = join(baseDir, match);
    if ((await lstat(matchedPath)).isDirectory()) targetPaths.push(join(matchedPath, ...literalSegments));
  }
  return targetPaths.sort();
}

// The links every tool overlay declares in `tool.json`. Tool links point into folders
// other programs own, so an existing file with content or a directory at the target is
// kept with a warning rather than backed up and replaced; an empty file is replaced.
export async function getToolLinkTargets(toolDirs: string[]): Promise<ILinkTarget[]> {
  const targets: ILinkTarget[] = [];
  for (const toolDir of toolDirs) {
    for (const link of readToolManifest(toolDir).links) {
      const sourcePath = resolveToolPath(link.source, toolDir);
      for (const targetPath of await expandLinkTarget(resolveToolPath(link.target, toolDir))) {
        targets.push({
          kind: "link",
          sourcePath,
          targetPath,
          description: link.description ?? `${basename(toolDir)} ${basename(targetPath)}`,
          keepExistingContent: true,
        });
      }
    }
  }
  return targets;
}
