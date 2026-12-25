import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { isJsonObject } from "./settingsSync/isJsonObject";
import { isJsonValue } from "./settingsSync/isJsonValue";
import type { IJsonObject, JsonValue } from "./settingsSync/types";

interface IInjector {
  // Connection details stay in memory. Identical connections share one refresh.
  connect(context: { harness: string; settings: Record<string, IJsonObject> }): IJsonObject | null;
  // Null means access was revoked. Throw only for retryable failures.
  refresh(connection: IJsonObject, signal: AbortSignal): Promise<JsonValue>;
  // Validate the snapshot on every read. An empty string omits this section.
  render(snapshot: unknown): string;
}

interface IInjectionOptions {
  root: string;
  paths: Map<string, string>;
  state: string;
  stagingDir: string;
  prompts: string[];
  settings: Map<string, IJsonObject>;
  // Undefined builds offline, an empty list refreshes all enabled injectors.
  refresh?: string[];
}

interface IInjectionResult {
  suffixes: Record<string, string>;
  refreshed: string[];
  failures: string[];
}

export async function discoverInjectors(overlays: string[], refresh?: string[]): Promise<Map<string, string>> {
  const paths = new Map<string, string>();
  for (const overlay of overlays) {
    const directory = join(overlay, "injectors");
    if (!existsSync(directory)) continue;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isFile() || !/^[a-z][a-z0-9-]*\.ts$/.test(entry.name)) continue;
      paths.set(entry.name.slice(0, -3), join(directory, entry.name));
    }
  }
  for (const id of refresh ?? []) {
    if (!paths.has(id)) throw new Error(`Unknown system injector: ${id}`);
  }
  return paths;
}

async function loadInjector(id: string, path: string): Promise<IInjector> {
  const { default: injector } = await import(pathToFileURL(path).href);
  if (
    typeof injector?.connect !== "function" ||
    typeof injector.refresh !== "function" ||
    typeof injector.render !== "function"
  ) {
    throw new Error(`Invalid system injector ${id}. Expected connect, refresh and render functions.`);
  }
  return injector;
}

async function readCache(path: string): Promise<IJsonObject> {
  if (!existsSync(path)) return {};
  const data: unknown = await Bun.file(path)
    .json()
    .catch(() => null);
  if (isJsonObject(data)) return data;
  console.warn("Ignoring unreadable system injector cache. Run just refresh to repopulate it.");
  return {};
}

async function saveCache(state: string, path: string, data: IJsonObject): Promise<void> {
  if (!Object.keys(data).length) {
    await rm(path, { force: true });
    return;
  }
  await mkdir(state, { recursive: true });
  const scratch = await mkdtemp(join(state, "injectors-"));
  try {
    const file = join(scratch, "snapshots.json");
    await writeFile(file, JSON.stringify(data) + "\n", { mode: 0o600 });
    await rename(file, path);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function renderSection(injector: IInjector, snapshot: unknown): string {
  if (snapshot === null || !isJsonValue(snapshot)) throw new Error("Invalid snapshot");
  return injector.render(snapshot).trim();
}

async function resolveSection(
  injector: IInjector,
  id: string,
  connection: IJsonObject,
  shouldRefresh: boolean,
  previous: JsonValue | undefined,
  result: IInjectionResult,
): Promise<{ section: string; snapshot?: JsonValue }> {
  if (shouldRefresh) {
    try {
      const snapshot = await injector.refresh(connection, AbortSignal.timeout(20_000));
      if (snapshot === null) {
        result.failures.push(`${id} access denied. Removed its cached section.`);
        return { section: "" };
      }
      return { section: renderSection(injector, snapshot), snapshot };
    } catch {
      // An HTTP or parser error can contain credentials or an untrusted response.
      // Report only the fallback that actually passes validation below.
    }
  }
  if (previous !== undefined) {
    try {
      const section = renderSection(injector, previous);
      if (shouldRefresh) result.failures.push(`${id} refresh failed. Using the last valid snapshot.`);
      return { section, snapshot: previous };
    } catch {
      console.warn(`Discarded invalid cached section for ${id}. Run just refresh ${id}.`);
    }
  }
  if (shouldRefresh) result.failures.push(`${id} refresh failed. No cached section is available.`);
  return { section: "" };
}

// Append after template expansion and recovery so injected data is never evaluated
// as EJS or considered part of the editable registry source.
export async function injectSystemSections(options: IInjectionOptions): Promise<IInjectionResult> {
  const { paths } = options;
  const result: IInjectionResult = { suffixes: {}, refreshed: [], failures: [] };
  const cachePath = join(options.state, "system-injectors.json");
  const previous = await readCache(cachePath);
  const next: IJsonObject = {};
  const sections = new Map<string, string[]>();
  for (const [id, path] of [...paths].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
    const injector = await loadInjector(id, path);
    const shouldRefresh = options.refresh !== undefined && (!options.refresh.length || options.refresh.includes(id));
    const rendered = new Map<string, string>();
    for (const prompt of options.prompts) {
      const [harness] = prompt.split("/");
      const settings = Object.fromEntries(
        [...options.settings]
          .filter(([file]) => file.startsWith(harness + "/"))
          .map(([file, value]) => [file.slice(harness.length + 1), value]),
      );
      const connection = injector.connect({ harness, settings });
      if (connection === null) continue;
      const key = new Bun.CryptoHasher("sha256").update(JSON.stringify([options.root, path, connection])).digest("hex");
      let section = rendered.get(key);
      if (section === undefined) {
        const resolved = await resolveSection(injector, id, connection, shouldRefresh, previous[key], result);
        if (resolved.snapshot !== undefined) next[key] = resolved.snapshot;
        section = resolved.section;
        rendered.set(key, section);
      }
      if (section) sections.set(prompt, [...(sections.get(prompt) ?? []), section]);
    }
    if (shouldRefresh && rendered.size) result.refreshed.push(id);
  }
  for (const [prompt, parts] of sections) {
    const target = join(options.stagingDir, prompt);
    const base = await Bun.file(target).text();
    const separator = base.endsWith("\n\n") || !base ? "" : base.endsWith("\n") ? "\n" : "\n\n";
    const suffix = separator + parts.join("\n\n") + "\n";
    await Bun.write(target, base + suffix);
    result.suffixes[prompt] = suffix;
  }
  if (!Bun.deepEquals(next, previous)) await saveCache(options.state, cachePath, next);
  return result;
}
