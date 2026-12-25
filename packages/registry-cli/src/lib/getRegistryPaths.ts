import { existsSync, readFileSync, readdirSync } from "fs";
import { homedir } from "os";
import { delimiter, join, resolve } from "path";

function resolveRepoRoot(): string {
  // Use process.cwd() so that smoke tests that clone the repo and run from the clone work correctly.
  return resolve(process.cwd());
}

export function resolvePathWithHome(inputPath: string, rootDir: string): string {
  const trimmed = inputPath.trim();
  if (trimmed === "~") {
    return homedir();
  }
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return join(homedir(), trimmed.slice(2));
  }
  return resolve(rootDir, trimmed);
}

export type IRegistryPaths = {
  root: string;
  /** Tool overlays under `tools/`, sorted by name; layered before `overlays`. */
  tools: string[];
  /** Private overlays from `AI_REGISTRY_OVERLAY`, in precedence order. */
  overlays: string[];
  harnesses: string;
  skills: string;
  commands: string;
  systemPrompt: string;
  output: string;
  /** Disposable development artifacts. */
  temp: string;
  /** Long-lived unchecked state, such as the settings-sync merge base. */
  state: string;
};

const TOOL_MANIFEST_NAME = "tool.json";

// A link bootstrap places in another program's folders, pointing at a file the
// registry manages. `target` may select existing directories with glob patterns.
export interface IToolLink {
  source: string;
  target: string;
  description?: string;
}

export interface IToolManifest {
  // Files the tool's own installer manages; `~` expands to the home directory and
  // relative paths resolve from the tool's directory.
  requires: string[];
  // Text that identifies the tool's settings values, such as its install directory, so
  // the tool's own edits to harness settings sync into its overlay.
  owns: string[];
  // Links bootstrap applies, with `source` and `target` resolved like `requires`.
  links: IToolLink[];
}

const ENVIRONMENT_REFERENCE = /\$\{([A-Za-z_][A-Za-z0-9_]*)(:-([^}]*))?\}/g;

// Expands `${NAME}` and `${NAME:-fallback}`, then `~`, and resolves a relative path from
// `rootDir`. As in the shell, the fallback also replaces a variable set to blank text.
export function resolveToolPath(inputPath: string, rootDir: string): string {
  const expandedPath = inputPath.replace(
    ENVIRONMENT_REFERENCE,
    (reference: string, name: string, fallbackClause: string | undefined, fallback: string | undefined) => {
      const value = process.env[name]?.trim();
      if (value) return value;
      if (fallbackClause === undefined) throw new Error(`${reference} is not set`);
      return fallback ?? "";
    },
  );
  return resolvePathWithHome(expandedPath, rootDir);
}

function getManifestValue(manifest: unknown, key: string): unknown {
  return typeof manifest === "object" && manifest !== null ? Reflect.get(manifest, key) : undefined;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function readStringList(manifest: unknown, key: string, manifestPath: string): string[] {
  const value = getManifestValue(manifest, key);
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(isNonEmptyString)) {
    throw new Error(`${manifestPath}: "${key}" must be a list of non-empty strings`);
  }
  return value;
}

function readLinks(manifest: unknown, manifestPath: string): IToolLink[] {
  const value = getManifestValue(manifest, "links");
  if (value === undefined) return [];
  const error = new Error(
    `${manifestPath}: "links" must be a list of objects with non-empty "source" and "target" and an optional non-empty "description"`,
  );
  if (!Array.isArray(value)) throw error;
  return value.map((link: unknown): IToolLink => {
    const source = getManifestValue(link, "source");
    const target = getManifestValue(link, "target");
    const description = getManifestValue(link, "description");
    if (!isNonEmptyString(source) || !isNonEmptyString(target)) throw error;
    if (description === undefined) return { source, target };
    if (!isNonEmptyString(description)) throw error;
    return { source, target, description };
  });
}

// Reads a tool overlay's optional `tool.json`.
export function readToolManifest(toolDir: string): IToolManifest {
  const manifestPath = join(toolDir, TOOL_MANIFEST_NAME);
  if (!existsSync(manifestPath)) return { requires: [], owns: [], links: [] };
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf-8"));
  return {
    requires: readStringList(manifest, "requires", manifestPath).map((path) => resolveToolPath(path, toolDir)),
    owns: readStringList(manifest, "owns", manifestPath),
    links: readLinks(manifest, manifestPath),
  };
}

// Each directory under `tools/` is one tool overlay. Sorting by code point keeps the
// layering order the same on every machine. A tool whose required paths are missing
// is not installed on this machine and is left out, so its settings never point at
// files that do not exist.
export function listToolOverlays(toolsDir: string, log: (message: string) => void = console.log): string[] {
  if (!existsSync(toolsDir)) return [];
  const toolDirs = readdirSync(toolsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort()
    .map((name) => join(toolsDir, name));
  return toolDirs.filter((toolDir) => {
    const missingPath = readToolManifest(toolDir).requires.find((path) => !existsSync(path));
    if (missingPath !== undefined) {
      log(`⏭️ Skipping tool overlay ${toolDir}: ${missingPath} does not exist on this machine`);
    }
    return missingPath === undefined;
  });
}

export function getRegistryOverlays(root: string): string[] {
  const rawOverlays = (process.env.AI_REGISTRY_OVERLAY ?? "").split(delimiter);
  const resolvedOverlays = rawOverlays.filter((entry) => entry.trim()).map((entry) => resolvePathWithHome(entry, root));
  const overlays: string[] = [];
  // Keep the last occurrence so repeated entries preserve last-wins precedence.
  const uniqueOverlays = Array.from(new Set(resolvedOverlays.reverse())).reverse();
  for (const resolvedOverlay of uniqueOverlays) {
    if (!existsSync(resolvedOverlay)) {
      console.warn(`⚠️ Overlay directory does not exist: ${resolvedOverlay} (from AI_REGISTRY_OVERLAY)`);
    } else {
      overlays.push(resolvedOverlay);
    }
  }
  return overlays;
}

export function getRegistryPaths(log: (message: string) => void = console.log): IRegistryPaths {
  const root = resolveRepoRoot();
  const overlays = getRegistryOverlays(root);

  return {
    root,
    tools: listToolOverlays(join(root, "tools"), log),
    overlays,
    harnesses: join(root, "harnesses"),
    skills: join(root, "skills"),
    commands: join(root, "commands"),
    systemPrompt: join(root, "system", "system.md"),
    output: join(root, ".output"),
    temp: join(root, ".tmp"),
    state: join(root, ".state"),
  };
}
